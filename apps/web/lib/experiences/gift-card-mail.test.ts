/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import assert from "node:assert/strict";
import test from "node:test";

import { giftEmailContent, type GiftEmail } from "./gift-card-mail";

const gift: GiftEmail = {
  to: "riley@example.com",
  code: "GIFT-ABCD-EFGH-JKMN-PQRS",
  kind: "card",
  valueCents: 7500,
  serviceTitle: null,
  recipientName: "Riley",
  purchaserName: "Bailey",
  message: "Enjoy!",
  expiresOn: null,
};

test("the gift email names the buyer, carries the code, and states the terms", () => {
  const mail = giftEmailContent(gift, "https://spa.example");
  assert.equal(mail.subject, "Bailey sent you a gift from The Pampered Soul");
  assert.match(mail.text, /Bailey sent you a \$75\.00 gift card/);
  assert.match(mail.text, /Your gift code: GIFT-ABCD-EFGH-JKMN-PQRS/);
  assert.match(mail.text, /https:\/\/spa\.example\/book/);
  assert.match(mail.text, /does not expire/);
  assert.deepEqual(mail.to, ["riley@example.com"]);
});

test("a gift with no separate buyer does not say the recipient sent it to themselves", () => {
  const mail = giftEmailContent({ ...gift, purchaserName: " riley ", message: null }, "https://spa.example");
  assert.equal(mail.subject, "Your gift code for The Pampered Soul");
  assert.match(mail.text, /Here is your \$75\.00 gift card/);
  assert.doesNotMatch(mail.text, /sent you/);
});

test("header injection through a name is flattened, and replaced codes say the old one is dead", () => {
  const mail = giftEmailContent(
    { ...gift, purchaserName: "Bailey\r\nBcc: attacker@example.com", replaced: true, kind: "voucher", serviceTitle: "Swedish", expiresOn: "2027-03-01" },
    "https://spa.example",
  );
  assert.doesNotMatch(mail.subject, /[\r\n]/);
  assert.equal(mail.subject, "Your new gift code for The Pampered Soul");
  assert.match(mail.text, /earlier code no longer works/);
  assert.match(mail.text, /expires on 2027-03-01/);
});
