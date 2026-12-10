import { z } from "zod";
import { prisma } from "@/lib/db";
import { eventVenture } from "@/lib/experiences/event-scope";
import { DEFAULT_EVENT_DESK, EVENT_DESKS, type EventDesk } from "@/lib/experiences/event-desks";
import { PublicError } from "@/lib/experiences/errors";
import { emailConfig, requireEmailConfig, unsubscribeSecretFor, verifyUnsubscribeToken } from "@/lib/experiences/messaging-config";
import { messagingIdentity } from "@/lib/experiences/messaging-auth";
import { marketingAudience } from "@/lib/experiences/messaging-worker";

export const campaignSchema = z.object({
  id: z.string().uuid(),
  subject: z.string().trim().min(1).max(150).regex(/^[^\r\n]+$/),
  body: z.string().trim().min(1).max(8000),
});

type MessagingIdentity = Awaited<ReturnType<typeof messagingIdentity>>;

export function resolveCampaignSender(identity: MessagingIdentity, desk: EventDesk = DEFAULT_EVENT_DESK) {
  const config = EVENT_DESKS[desk];
  const profile = identity?.owner && identity.email ? {
    businessKey: config.businessKey,
    senderName: config.name,
    replyTo: identity.email,
    mailingAddress: (desk === "jade" ? process.env.JADE_EVENTS_MESSAGING_OWNER_MAILING_ADDRESS : process.env.MESSAGING_OWNER_MAILING_ADDRESS)?.trim() ?? "",
  } : identity?.vendor?.businessKey !== config.businessKey ? identity?.vendor : null;
  if (!profile) return null;

  const setupMessage = !profile.mailingAddress ? `Add ${config.name}’s mailing address to enable campaigns.` : null;
  return { profile, setupMessage };
}

export async function campaignDesk(desk: EventDesk = DEFAULT_EVENT_DESK) {
  const identity = await messagingIdentity(desk);
  const sender = resolveCampaignSender(identity, desk);
  if (!sender) return { identity, desk: null };
  const venture = await eventVenture(desk);
  const { businessKey } = sender.profile;
  const [recipientCount, campaigns] = await Promise.all([
    prisma.businessCrmContact.count({ where: marketingAudience(venture.id, businessKey) }),
    prisma.marketingCampaign.findMany({
      where: { ventureId: venture.id, businessKey }, orderBy: { createdAt: "desc" }, take: 10,
      select: { id: true, subject: true, createdAt: true, messages: { select: { status: true } } },
    }),
  ]);
  return { identity, desk: { sender: sender.profile, recipientCount, campaigns, setupMessage: sender.setupMessage, sendingAddress: emailConfig(desk)?.from } };
}

export async function queueCampaign(raw: unknown, desk: EventDesk = DEFAULT_EVENT_DESK) {
  const config = requireEmailConfig(desk);
  const sender = resolveCampaignSender(await messagingIdentity(desk), desk);
  if (!sender) throw new PublicError("Sign in with an authorized owner or vendor account to send email.", 403);
  if (sender.setupMessage) throw new PublicError(sender.setupMessage, 403);
  const { profile } = sender;
  const input = campaignSchema.parse(raw);
  const venture = await eventVenture(desk);
  const campaignId = `${venture.id}:${profile.businessKey}:${input.id}`;
  const where = { id: campaignId };
  const existing = await prisma.marketingCampaign.findUnique({ where });
  if (existing) return;
  const contacts = await prisma.businessCrmContact.findMany({
    where: marketingAudience(venture.id, profile.businessKey), select: { id: true },
  });
  if (!contacts.length) throw new PublicError("No contacts currently opt in to your marketing emails.");
  const { businessKey, senderName, replyTo, mailingAddress } = profile;
  await prisma.marketingCampaign.upsert({ where, update: {}, create: {
    id: campaignId, ventureId: venture.id, businessKey, senderName, replyTo,
    gmailFrom: config.provider === "gmail" ? config.from : null, mailingAddress,
    subject: input.subject, body: input.body,
    messages: { createMany: { data: contacts.map(({ id }) => ({
      kind: "campaign_email", contactId: id, dedupeKey: `campaign:${input.id}:${id}`,
    })) } },
  } });
}

export async function unsubscribeMarketing(token: string, desk: EventDesk = DEFAULT_EVENT_DESK) {
  const secret = unsubscribeSecretFor(desk);
  const id = secret && verifyUnsubscribeToken(token, secret);
  if (!id) return false;
  const venture = await eventVenture(desk);
  return prisma.$transaction(async (tx) => {
    const contact = await tx.businessCrmContact.findFirst({ where: { id, ventureId: venture.id } });
    if (!contact) return false;
    const update = await tx.businessCrmContact.updateMany({ where: { id, status: { not: "revoked" } }, data: {
      status: "revoked", email: null, phone: null, followUpStatus: "none", lastInteraction: "Unsubscribed from vendor email",
    } });
    await tx.vendorConsent.updateMany({ where: {
      guestId: contact.guestId, vendor: { businessKey: contact.businessKey, event: { ventureId: venture.id } },
      granted: true, revokedAt: null,
    }, data: { granted: false, revokedAt: new Date() } });
    if (update.count) await tx.consentAudit.create({ data: {
      guestId: contact.guestId, businessKey: contact.businessKey, action: "revoke_marketing", channelScope: "email", source: "email_unsubscribe",
    } });
    return true;
  });
}
