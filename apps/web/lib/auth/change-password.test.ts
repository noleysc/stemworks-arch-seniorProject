/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { AuthApiError, type Session, type User } from "@supabase/supabase-js";

import { changeAccountPassword } from "@/lib/auth/change-password";

const user: User = {
  id: "account-id",
  email: "staff@example.com",
  email_confirmed_at: "2026-01-01T00:00:00Z",
  created_at: "2026-01-01T00:00:00Z",
  app_metadata: {},
  user_metadata: {},
  aud: "authenticated",
};
const session: Session = {
  user,
  access_token: "new-access-token",
  refresh_token: "new-refresh-token",
  token_type: "bearer",
  expires_in: 3600,
};
const desk = { surface: "desk", staffEmail: user.email } as const;

function passwordForm(confirmation = " new password ") {
  const form = new FormData();
  form.set("currentPassword", " current password ");
  form.set("newPassword", " new password ");
  form.set("confirmation", confirmation);
  return form;
}

function authClients() {
  type CurrentAuth = Parameters<typeof changeAccountPassword>[1];
  type FreshAuth = Parameters<typeof changeAccountPassword>[2];
  return {
    current: { getUser: mock.fn<CurrentAuth["getUser"]>(async () => ({ data: { user }, error: null })) },
    fresh: {
      signInWithPassword: mock.fn<FreshAuth["signInWithPassword"]>(async () => ({
        data: { user, session }, error: null,
      })),
      updateUser: mock.fn<FreshAuth["updateUser"]>(async () => ({ data: { user }, error: null })),
      signOut: mock.fn<FreshAuth["signOut"]>(async () => ({ error: null })),
    },
  };
}

test("password change rejects mismatched confirmation before authenticating", async () => {
  const { current, fresh } = authClients();
  const result = await changeAccountPassword(passwordForm("different"), current, fresh, desk);

  assert.deepEqual(result, { error: "The new passwords don’t match." });
  assert.equal(current.getUser.mock.callCount(), 0);
  assert.equal(fresh.signInWithPassword.mock.callCount(), 0);
});

test("desk password change requires the Supabase identity to match the desk account", async () => {
  const { current, fresh } = authClients();
  const result = await changeAccountPassword(passwordForm(), current, fresh, {
    surface: "desk", staffEmail: "another@example.com",
  });

  assert.deepEqual(result, { error: "Sign in again to change your password." });
  assert.equal(fresh.signInWithPassword.mock.callCount(), 0);
});

test("a demo role without an email session cannot change a password", async () => {
  const { current, fresh } = authClients();
  const result = await changeAccountPassword(passwordForm(), current, fresh, { surface: "desk" });

  assert.deepEqual(result, { error: "Sign in again to change your password." });
  assert.equal(current.getUser.mock.callCount(), 0);
  assert.equal(fresh.updateUser.mock.callCount(), 0);
});

test("a password-backed desk account can change its own password", async () => {
  const { current, fresh } = authClients();
  const result = await changeAccountPassword(passwordForm(), current, fresh, desk);

  assert.deepEqual(result, { ok: true });
  assert.equal(fresh.updateUser.mock.callCount(), 1);
});

test("a signed-out Messaging user cannot start a password change", async () => {
  const { current, fresh } = authClients();
  current.getUser.mock.mockImplementation(async () => ({
    data: { user: null }, error: new AuthApiError("Auth session missing", 401, "session_not_found"),
  }));

  const result = await changeAccountPassword(passwordForm(), current, fresh, { surface: "messaging" });

  assert.deepEqual(result, { error: "Sign in again to change your password." });
  assert.equal(fresh.signInWithPassword.mock.callCount(), 0);
});

test("an incorrect current password never reaches the password update", async () => {
  const { current, fresh } = authClients();
  fresh.signInWithPassword.mock.mockImplementation(async () => ({
    data: { user: null, session: null }, error: new AuthApiError("Invalid credentials", 400, "invalid_credentials"),
  }));

  const result = await changeAccountPassword(passwordForm(), current, fresh, desk);

  assert.deepEqual(result, { error: "The current password is incorrect." });
  assert.equal(fresh.updateUser.mock.callCount(), 0);
  assert.equal(fresh.signOut.mock.callCount(), 0);
});

test("reauthentication must return the same account ID", async () => {
  const { current, fresh } = authClients();
  const otherUser = { ...user, id: "other-id" };
  fresh.signInWithPassword.mock.mockImplementation(async () => ({
    data: { user: otherUser, session: { ...session, user: otherUser } }, error: null,
  }));

  const result = await changeAccountPassword(passwordForm(), current, fresh, desk);

  assert.deepEqual(result, { error: "Sign in again to change your password." });
  assert.equal(fresh.updateUser.mock.callCount(), 0);
  assert.deepEqual(fresh.signOut.mock.calls[0].arguments, [{ scope: "local" }]);
});

test("a Messaging-only user changes their password through the fresh session", async () => {
  const { current, fresh } = authClients();
  const result = await changeAccountPassword(passwordForm(), current, fresh, { surface: "messaging" });

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(fresh.signInWithPassword.mock.calls[0].arguments, [
    { email: user.email, password: " current password " },
  ]);
  assert.deepEqual(fresh.updateUser.mock.calls[0].arguments, [
    { password: " new password ", current_password: " current password " },
  ]);
  assert.equal(fresh.signOut.mock.callCount(), 0);
});

test("a rejected new password closes only the temporary session", async () => {
  const { current, fresh } = authClients();
  fresh.updateUser.mock.mockImplementation(async () => ({
    data: { user: null }, error: new AuthApiError("Weak password", 422, "weak_password"),
  }));

  const result = await changeAccountPassword(passwordForm(), current, fresh, desk);

  assert.deepEqual(result, { error: "The new password doesn’t meet the account’s password requirements." });
  assert.deepEqual(fresh.signOut.mock.calls[0].arguments, [{ scope: "local" }]);
});
