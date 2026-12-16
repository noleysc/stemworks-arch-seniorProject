/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { retireFailedInvitation } from "@/lib/auth/accounts";

function recordingDb() {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const db = {
    async $executeRaw(strings: TemplateStringsArray, ...values: unknown[]) {
      calls.push({ sql: strings.join("?"), values });
      return 1;
    },
  } as unknown as Parameters<typeof retireFailedInvitation>[0];
  return { calls, db };
}

for (const code of ["email_exists", "user_already_exists"] as const) {
  test(`a ${code} invite failure retires only its exact provisioning reservation`, async () => {
    const { calls, db } = recordingDb();
    const failure = await retireFailedInvitation(db, {
      id: "11111111-1111-4111-8111-111111111111",
      invited_by: "22222222-2222-4222-8222-222222222222",
    }, code);

    assert.equal(failure?.status, 409);
    assert.match(failure?.message ?? "", /already has a Supabase account/);
    assert.equal(calls.length, 2);
    assert.match(calls[0].sql, /WHERE id = \?::uuid AND status = 'provisioning' AND auth_id IS NULL/);
    assert.deepEqual(calls[0].values, ["11111111-1111-4111-8111-111111111111"]);
    assert.deepEqual(calls[1].values, [
      "22222222-2222-4222-8222-222222222222",
      "11111111-1111-4111-8111-111111111111",
      "invite_failed_existing_auth_user",
    ]);
  });
}

test("a weak temporary password retires the retryable email reservation", async () => {
  const { calls, db } = recordingDb();
  const failure = await retireFailedInvitation(db, {
    id: "11111111-1111-4111-8111-111111111111",
    invited_by: "22222222-2222-4222-8222-222222222222",
  }, "weak_password");

  assert.equal(failure?.status, 409);
  assert.match(failure?.message ?? "", /password policy/);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].values[2], "invite_failed_weak_password");
});

test("transient provisioning failures keep the reservation available for retry", async () => {
  const { calls, db } = recordingDb();
  const failure = await retireFailedInvitation(db, {
    id: "11111111-1111-4111-8111-111111111111",
    invited_by: "22222222-2222-4222-8222-222222222222",
  }, "unexpected_failure");

  assert.equal(failure, null);
  assert.equal(calls.length, 0);
});
