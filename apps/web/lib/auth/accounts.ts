import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { getSupabaseServiceRoleKey } from "@/lib/supabase/env";
import { parseStaffMemberships } from "./staff-memberships";
import type { AppRole } from "./roles";
import type { DemoSessionState } from "./session";
import type { VentureKey } from "./ventures";

export const inviteRoles = ["app_owner", "owner", "manager", "employee", "vendor"] as const;
export type InviteRole = typeof inviteRoles[number];
type AccountRole = InviteRole | "customer";
type AccountStatus = "provisioning" | "pending" | "active" | "revoked";

type Member = {
  id: string;
  auth_id: string | null;
  email: string;
  role: AccountRole;
  venture: VentureKey;
  status: AccountStatus;
  invited_by: string | null;
  temporary_secret: string | null;
  manage_people: boolean;
  can_remove_app_owners: boolean;
  auth_removed_at: Date | null;
  session_version: bigint;
};
type Db = Prisma.TransactionClient;

export class AccountError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

export function peopleRoles(actor: Pick<Member, "role" | "manage_people">): readonly InviteRole[] {
  if (actor.role === "app_owner") return inviteRoles;
  if (actor.role === "owner") return ["owner", "manager", "employee", "vendor"];
  if (actor.role === "manager" && actor.manage_people) return ["employee", "vendor"];
  return [];
}

function canRemove(actor: Member, target: Member) {
  if (actor.id === target.id || target.can_remove_app_owners) return false;
  if (target.role === "app_owner") return actor.can_remove_app_owners;
  if (actor.role === "app_owner") return target.role !== "customer";
  return actor.venture === target.venture && peopleRoles(actor).some((role) => role === target.role);
}

function canDelegate(actor: Member, target: Member) {
  return target.role === "manager" && target.status === "active" &&
    (actor.role === "app_owner" || (actor.role === "owner" && actor.venture === target.venture));
}

function canReveal(actor: Member, member: Member) {
  return member.invited_by === actor.id && member.status === "pending" &&
    peopleRoles(actor).some((role) => role === member.role);
}

function secretKey() {
  const secret = process.env.ACCOUNT_INVITE_SECRET?.trim() || getSupabaseServiceRoleKey();
  if (!secret) throw new Error("Account invitation encryption is not configured.");
  return createHmac("sha256", secret).update("stemworks/accounts/v1").digest();
}

function encrypt(value: string, context: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretKey(), iv);
  cipher.setAAD(Buffer.from(context));
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}

function decrypt(value: string, context: string) {
  const bytes = Buffer.from(value, "base64url");
  const cipher = createDecipheriv("aes-256-gcm", secretKey(), bytes.subarray(0, 12));
  cipher.setAAD(Buffer.from(context));
  cipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString("utf8");
}

export const setupCookieName = "stemworks-password-setup";
export const setupMaxAge = 15 * 60;

export function setupProof(id: string) {
  return encrypt(JSON.stringify({ id, expires: Date.now() + setupMaxAge * 1000 }), "password-setup");
}

export function readSetupProof(proof: string | undefined): string | null {
  if (!proof) return null;
  try {
    const { id, expires } = JSON.parse(decrypt(proof, "password-setup"));
    return typeof id === "string" && typeof expires === "number" && expires > Date.now() ? id : null;
  } catch {
    return null;
  }
}

// Serialize invitation, completion and removal decisions across server instances.
function change<T>(run: (tx: Db) => Promise<T>) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(62410026)`;
    return run(tx);
  }, { maxWait: 10_000, timeout: 30_000 });
}

export async function memberByEmail(email: string, db: Db = prisma) {
  const [member] = await db.$queryRaw<Member[]>`SELECT * FROM stemworks_accounts.members WHERE email = ${email}
    ORDER BY (status <> 'revoked') DESC, created_at DESC LIMIT 1`;
  return member ?? null;
}

/** Called only after Supabase verifies the password and confirms the address.
 * The legacy venture column is required but conveys no customer permissions. */
export async function enrollCustomer(email: string, authId: string) {
  await prisma.$executeRaw`
    INSERT INTO stemworks_accounts.members (auth_id, email, role, venture, status)
    SELECT u.id, ${email}, 'customer', 'pampered_soul', 'active'
    FROM auth.users u
    WHERE u.id = ${authId}::uuid AND lower(btrim(u.email)) = ${email}
      AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM stemworks_accounts.members WHERE email = ${email})
    ON CONFLICT DO NOTHING`;
  const member = await memberByEmail(email);
  return member?.role === "customer" ? member : null;
}

async function memberById(db: Db, id: string) {
  const [member] = await db.$queryRaw<Member[]>`SELECT * FROM stemworks_accounts.members WHERE id = ${id}::uuid`;
  return member ?? null;
}

export function accountSession(
  member: Pick<Member, "status" | "auth_id" | "role" | "venture" | "email" | "session_version">,
  authId: string,
): DemoSessionState {
  if (member.status !== "active" || member.auth_id !== authId) throw new AccountError("This account does not have access.", 403);
  const sessionVersion = Number(member.session_version);
  if (!Number.isSafeInteger(sessionVersion) || sessionVersion < 1) {
    throw new AccountError("Invalid account session version.", 500);
  }
  return {
    signedIn: true,
    appOwner: member.role === "app_owner",
    activeVenture: member.venture,
    role: (member.role === "app_owner" ? "owner" : member.role) satisfies AppRole,
    staffEmail: member.email,
    staffId: authId,
    sessionVersion,
  };
}

async function importExistingAccounts(db: Db) {
  const entries = Object.entries(parseStaffMemberships()).map(([email, membership]) => ({
    email,
    role: membership.appOwner ? "app_owner" : membership.role,
    venture: membership.appOwner ? membership.activeVenture : membership.venture,
  }));
  if (!entries.length) return;
  await db.$executeRaw`
    INSERT INTO stemworks_accounts.members (auth_id, email, role, venture, status)
    SELECT u.id, e.email, e.role, e.venture, 'active'
    FROM jsonb_to_recordset(${JSON.stringify(entries)}::jsonb) AS e(email text, role text, venture text)
    JOIN auth.users u ON lower(btrim(u.email)) = e.email AND u.email_confirmed_at IS NOT NULL
      AND NOT u.is_sso_user AND u.deleted_at IS NULL
    LEFT JOIN stemworks_accounts.members m ON m.email = e.email
    WHERE m.id IS NULL
    ON CONFLICT DO NOTHING`;
}

export async function importExistingMember(email: string) {
  await importExistingAccounts(prisma);
  return memberByEmail(email);
}

async function actorFor(db: Db, session: DemoSessionState) {
  if (!session.staffEmail || !session.signedIn) throw new AccountError("Sign in with a Stemworks account.", 401);
  if (!["owner", "manager"].includes(session.role) && !session.appOwner) {
    throw new AccountError("You do not have permission to manage accounts.", 403);
  }
  await importExistingAccounts(db);
  const actor = await memberByEmail(session.staffEmail, db);
  if (!actor || actor.status !== "active" || !actor.auth_id ||
      (session.staffId && session.staffId !== actor.auth_id) || !peopleRoles(actor).length) {
    throw new AccountError("You do not have permission to manage accounts.", 403);
  }
  return actor;
}

async function audit(db: Db, actor: string, target: string, action: string) {
  await db.$executeRaw`INSERT INTO stemworks_accounts.activity (actor_id, target_id, action)
    VALUES (${actor}::uuid, ${target}::uuid, ${action})`;
}

export async function retireFailedInvitation(
  db: Pick<Db, "$executeRaw">,
  member: Pick<Member, "id" | "invited_by">,
  errorCode: string | undefined,
): Promise<AccountError | null> {
  const failure = errorCode === "email_exists" || errorCode === "user_already_exists"
    ? {
        action: "invite_failed_existing_auth_user",
        message: "This email already has a Supabase account. Its password was not changed.",
      }
    : errorCode === "weak_password"
      ? {
          action: "invite_failed_weak_password",
          message: "This Supabase project’s password policy rejected the temporary password.",
        }
      : null;
  if (!failure) return null;

  // Match the exact still-unlinked reservation. Never remove an Auth user or
  // another member row merely because it has the same email address.
  const retired = await db.$executeRaw`UPDATE stemworks_accounts.members
    SET status = 'revoked', temporary_secret = NULL, auth_removed_at = now()
    WHERE id = ${member.id}::uuid AND status = 'provisioning' AND auth_id IS NULL`;
  if (retired === 1 && member.invited_by) {
    await db.$executeRaw`INSERT INTO stemworks_accounts.activity (actor_id, target_id, action)
      VALUES (${member.invited_by}::uuid, ${member.id}::uuid, ${failure.action})`;
  }
  return new AccountError(failure.message, 409);
}

export async function listPeople(session: DemoSessionState) {
  const actor = await actorFor(prisma, session);
  const members = await prisma.$queryRaw<Member[]>`SELECT id, email, role, venture, status, invited_by,
    manage_people, can_remove_app_owners, auth_removed_at FROM stemworks_accounts.members
    WHERE role != 'customer' AND (${actor.role} = 'app_owner' OR (venture = ${actor.venture} AND role != 'app_owner'))
      AND (${actor.role} != 'manager' OR role IN ('employee', 'vendor'))
    ORDER BY email`;
  return {
    roles: peopleRoles(actor),
    venture: actor.role === "app_owner" ? null : actor.venture,
    people: members.map((member) => ({
      id: member.id, email: member.email, role: member.role, venture: member.venture, status: member.status,
      managePeople: member.manage_people, canDelegate: canDelegate(actor, member),
      canReveal: canReveal(actor, member),
      canRemove: canRemove(actor, member) && (member.status !== "revoked" || !member.auth_removed_at),
    })),
  };
}

export async function invitePerson(session: DemoSessionState, input: { email: string; role: InviteRole; venture?: VentureKey }) {
  const reserved = await change(async (db) => {
    const actor = await actorFor(db, session);
    if (!peopleRoles(actor).includes(input.role)) throw new AccountError("You cannot invite this role.", 403);
    const venture = input.role === "app_owner" ? session.activeVenture : actor.role === "app_owner" ? input.venture : actor.venture;
    if (!venture) throw new AccountError("Choose a venture for this account.");
    if (actor.role !== "app_owner" && input.venture && input.venture !== venture) {
      throw new AccountError("You cannot invite people to another venture.", 403);
    }
    const existing = await memberByEmail(input.email, db);
    if (existing && (existing.status !== "revoked" || !existing.auth_removed_at)) {
      if (existing.status === "provisioning" && existing.invited_by === actor.id &&
          existing.role === input.role && existing.venture === venture) return existing.id;
      throw new AccountError("This email already has an account or an invitation.", 409);
    }
    const id = randomUUID();
    // Include every commonly required character class, with enough random
    // entropy that stricter Supabase password policies can accept invitations.
    const password = `Aa1!${randomBytes(18).toString("base64url")}`;
    await db.$executeRaw`
      INSERT INTO stemworks_accounts.members (id, email, role, venture, status, invited_by, temporary_secret)
      VALUES (${id}::uuid, ${input.email}, ${input.role}, ${venture}, 'provisioning', ${actor.id}::uuid, ${encrypt(password, id)})`;
    await audit(db, actor.id, id, "invite");
    return id;
  });

  const provisioningFailure = await change(async (db) => {
    const actor = await actorFor(db, session);
    const member = await memberById(db, reserved);
    if (!member || member.invited_by !== actor.id || !peopleRoles(actor).includes(input.role)) {
      throw new AccountError("You cannot provision this invitation.", 403);
    }
    if (member.status === "pending") return null;
    if (member.status !== "provisioning" || !member.temporary_secret) throw new AccountError("The invitation has changed.", 409);
    const { data, error } = await createSupabaseServiceClient().auth.admin.createUser({
      email: member.email,
      email_confirm: true,
      password: decrypt(member.temporary_secret, member.id),
      app_metadata: { stemworks_invite_id: member.id },
    });
    const permanentFailure = await retireFailedInvitation(db, member, error?.code);
    if (permanentFailure) return permanentFailure;
    if (error || !data.user) throw new AccountError("Could not create the account. Submit the same invitation to retry.", 503);
    const saved = await memberById(db, member.id);
    if (!saved || saved.auth_id !== data.user.id || saved.status !== "pending") {
      throw new AccountError("Supabase did not finish linking the invitation. Check the deployment configuration.", 503);
    }
    return null;
  });
  if (provisioningFailure) throw provisioningFailure;
  return reserved;
}

export async function revealInvitation(session: DemoSessionState, id: string) {
  return change(async (db) => {
    const actor = await actorFor(db, session);
    const member = await memberById(db, id);
    if (!member || !canReveal(actor, member) || !member.temporary_secret) {
      throw new AccountError("The temporary password is no longer available.", 403);
    }
    return decrypt(member.temporary_secret, member.id);
  });
}

export async function delegatePeople(session: DemoSessionState, id: string, enabled: boolean) {
  await change(async (db) => {
    const actor = await actorFor(db, session);
    const member = await memberById(db, id);
    if (!member || !canDelegate(actor, member)) throw new AccountError("You cannot change this permission.", 403);
    await db.$executeRaw`UPDATE stemworks_accounts.members SET manage_people = ${enabled} WHERE id = ${id}::uuid`;
    await audit(db, actor.id, id, enabled ? "enable_people_management" : "disable_people_management");
  });
}

export async function removePerson(session: DemoSessionState, id: string) {
  const authId = await change(async (db) => {
    const actor = await actorFor(db, session);
    const member = await memberById(db, id);
    if (!member || !canRemove(actor, member)) throw new AccountError("You cannot remove this account.", 403);
    if (member.role === "owner" && member.status === "active") {
      const [other] = await db.$queryRaw<{ id: string }[]>`
        SELECT id FROM stemworks_accounts.members WHERE venture = ${member.venture} AND role = 'owner'
          AND status = 'active' AND id != ${member.id}::uuid LIMIT 1`;
      if (!other) throw new AccountError("Add another active Business Owner before removing this one.", 409);
    }
    if (member.status !== "revoked") {
      await db.$executeRaw`UPDATE stemworks_accounts.members SET status = 'revoked',
        temporary_secret = NULL, manage_people = false,
        auth_removed_at = CASE WHEN auth_id IS NULL THEN now() ELSE NULL END WHERE id = ${id}::uuid`;
      await audit(db, actor.id, id, "remove_access");
    }
    return member.auth_id && !member.auth_removed_at ? member.auth_id : null;
  });
  if (authId) {
    const { error } = await createSupabaseServiceClient().auth.admin.deleteUser(authId, true);
    if (error && error.code !== "user_not_found") {
      throw new AccountError("Stemworks access was removed, but Supabase sign-in could not be disabled. Retry removal.", 503);
    }
    await prisma.$executeRaw`UPDATE stemworks_accounts.members SET auth_removed_at = now() WHERE id = ${id}::uuid`;
  }
}

export async function completeInvitation<T>(authId: string, update: (account: {
  id: string; email: string; password: string;
}) => Promise<T>) {
  return change(async (db) => {
    const [member] = await db.$queryRaw<Member[]>`SELECT * FROM stemworks_accounts.members WHERE auth_id = ${authId}::uuid`;
    if (!member || member.status !== "pending" || !member.temporary_secret) {
      throw new AccountError("This setup link is no longer available. Sign in again.", 403);
    }
    const result = await update({ id: member.id, email: member.email, password: decrypt(member.temporary_secret, member.id) });
    const saved = await memberById(db, member.id);
    if (saved?.status !== "active") throw new AccountError("Supabase did not finish password setup. Contact your inviter.", 503);
    return result;
  });
}
