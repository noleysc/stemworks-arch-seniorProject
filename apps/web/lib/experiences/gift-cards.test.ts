/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { type TestContext } from "node:test";

import { prisma } from "@/lib/db";
import {
  bookServiceAppointment,
  collectAppointmentPayment,
  markAppointmentRefunded,
  spaAppointmentReport,
} from "@/lib/experiences/appointments";
import { PublicError } from "@/lib/experiences/errors";
import { normalizeGiftCode } from "@/lib/experiences/gift-card-rules";
import {
  convertVoucherToCard,
  giftBalance,
  giftSummary,
  issueGift,
  listGifts,
  purchaseGift,
  redeemGift,
  replaceGiftCode,
  returnUnlinkedRedemption,
  voidGift,
} from "@/lib/experiences/gift-cards";

const demoCard = { cardholderName: "Gift Buyer", cardNumber: "4242424242424242", expMonth: 12, expYear: 2099, cvc: "123" };
const declinedCard = { ...demoCard, cardNumber: "4000000000000002" };

/** Each test gets its own buyer, client, and day so parallel test files never share a slot or a gift. */
function scope(t: TestContext) {
  const id = randomUUID();
  const buyer = `gift-buyer-${id}@example.com`;
  const client = `gift-client-${id}@example.com`;
  const day = `2047-${String(1 + (parseInt(id.slice(0, 2), 16) % 12)).padStart(2, "0")}-${String(1 + (parseInt(id.slice(2, 4), 16) % 28)).padStart(2, "0")}`;
  t.after(async () => {
    await prisma.serviceAppointment.deleteMany({ where: { clientEmail: client } });
    await prisma.giftCard.deleteMany({ where: { OR: [{ purchaserEmail: buyer }, { recipientEmail: client }] } });
    await prisma.guestProfile.deleteMany({ where: { email: client } });
  });
  return { buyer, client, day };
}

function buy(buyer: string, overrides: Record<string, unknown> = {}) {
  return purchaseGift({
    kind: "card",
    amountCents: 5_000,
    purchaserName: "Gift Buyer",
    purchaserEmail: buyer,
    recipientName: "Gift Recipient",
    paymentRequestId: randomUUID(),
    payment: demoCard,
    ...overrides,
  } as Parameters<typeof purchaseGift>[0]);
}

function book(client: string, day: string, overrides: Record<string, unknown> = {}) {
  return bookServiceAppointment({
    serviceKey: "swedish-50",
    appointmentOn: day,
    startsAtLabel: "10:00 AM",
    clientName: "Gift Recipient",
    clientEmail: client,
    clientPhone: "239-555-0142",
    ...overrides,
  } as Parameters<typeof bookServiceAppointment>[0]);
}

async function rejects(action: Promise<unknown>, pattern: RegExp) {
  await assert.rejects(action, (error: unknown) => {
    assert.ok(error instanceof PublicError, `expected a guest-facing error, got ${String(error)}`);
    assert.match(error.message, pattern);
    return true;
  });
}

test("buying a gift card charges the buyer and returns a code that is never stored", async (t) => {
  const { buyer } = scope(t);
  const { gift, code } = await buy(buyer, { recipientEmail: "", message: "Happy birthday" });

  assert.match(code ?? "", /^GIFT-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(gift.state, "active");
  assert.equal(gift.balanceCents, 5_000);
  assert.equal(gift.amountPaidCents, 5_000);
  assert.equal(gift.expiresOn, null);
  assert.equal(gift.maskedCode.slice(-4), code!.slice(-4));

  const row = await prisma.giftCard.findFirstOrThrow({ where: { purchaserEmail: buyer }, include: { entries: true } });
  const body = normalizeGiftCode(code)!;
  assert.ok(!JSON.stringify(row).includes(body), "the redemption code must not be stored");
  assert.match(row.paymentRef ?? "", /^pay_demo_/);
  assert.deepEqual(row.entries.map((entry) => [entry.kind, entry.amountCents]), [["issue", 5_000]]);

  const balance = await giftBalance(code!.toLowerCase().replaceAll("-", " "));
  assert.deepEqual(
    { state: balance.state, balanceCents: balance.balanceCents, kind: balance.kind },
    { state: "active", balanceCents: 5_000, kind: "card" },
  );
  assert.ok(!("purchaserEmail" in balance) && !("recipientName" in balance), "a balance check must not reveal people");
});

test("a declined card issues no gift, and the request cannot be replayed into one", async (t) => {
  const { buyer } = scope(t);
  const paymentRequestId = randomUUID();
  await rejects(buy(buyer, { paymentRequestId, payment: declinedCard }), /declined/);

  const row = await prisma.giftCard.findFirstOrThrow({ where: { purchaserEmail: buyer } });
  assert.equal(row.status, "payment_failed");
  assert.equal(row.codeHash, null);
  assert.equal(row.balanceCents, 0);
  assert.equal((await listGifts({ query: buyer })).length, 0);
  await rejects(buy(buyer, { paymentRequestId }), /did not go through/);
});

test("retrying a purchase never charges or issues twice", async (t) => {
  const { buyer } = scope(t);
  const paymentRequestId = randomUUID();
  const first = await buy(buyer, { paymentRequestId });
  const retry = await buy(buyer, { paymentRequestId });

  assert.equal(await prisma.giftCard.count({ where: { purchaserEmail: buyer } }), 1);
  assert.equal(retry.gift.id, first.gift.id);
  assert.equal(retry.gift.balanceCents, 5_000);
  // The retry means the buyer never saw the first code, so only the code they now hold works.
  assert.notEqual(retry.code, first.code);
  await rejects(giftBalance(first.code!), /couldn’t find/);
  assert.equal((await giftBalance(retry.code!)).balanceCents, 5_000);

  await rejects(buy(buyer, { paymentRequestId, amountCents: 20_000 }), /different gift/);
});

test("a gift card that covers the service books it without a card", async (t) => {
  const { buyer, client, day } = scope(t);
  const { code, gift } = await buy(buyer, { amountCents: 20_000 });
  const appointment = await book(client, day, { giftCode: code });

  assert.equal(appointment.paymentStatus, "paid");
  assert.equal(appointment.status, "confirmed");
  assert.equal(appointment.amountPaidCents, 9_000);
  assert.equal(appointment.giftAppliedCents, 9_000);
  assert.equal(appointment.paymentBrand, "gift");
  assert.equal(appointment.balanceDueCents, 0);
  assert.equal((await giftBalance(code!)).balanceCents, 11_000);

  const entries = await prisma.giftCardEntry.findMany({ where: { giftCardId: gift.id }, orderBy: { createdAt: "asc" } });
  assert.deepEqual(entries.map((entry) => [entry.kind, entry.amountCents, entry.appointmentId]), [
    ["issue", 20_000, null],
    ["redeem", -9_000, appointment.id],
  ]);
});

test("a smaller gift card is used up first and the card pays only the rest", async (t) => {
  const { buyer, client, day } = scope(t);
  const { code } = await buy(buyer);

  await rejects(book(client, day, { giftCode: code }), /covers \$50\.00.*remaining \$40\.00/);
  assert.equal((await giftBalance(code!)).balanceCents, 5_000, "a booking that needs a card must not spend the gift");

  const appointment = await book(client, day, { giftCode: code, payment: demoCard });
  assert.equal(appointment.paymentStatus, "paid");
  assert.equal(appointment.amountPaidCents, 9_000);
  assert.equal(appointment.giftAppliedCents, 5_000);
  assert.match(appointment.paymentRef ?? "", /^pay_demo_/);
  const balance = await giftBalance(code!);
  assert.deepEqual([balance.state, balance.balanceCents], ["redeemed", 0]);
  await rejects(book(client, day, { giftCode: code, startsAtLabel: "2:00 PM", payment: demoCard }), /no balance left/);
});

test("the gift goes back when the card for the remainder is declined", async (t) => {
  const { buyer, client, day } = scope(t);
  const { code, gift } = await buy(buyer);

  await rejects(book(client, day, { giftCode: code, payment: declinedCard }), /declined/);
  assert.equal((await giftBalance(code!)).balanceCents, 5_000);
  assert.equal(await prisma.serviceAppointment.count({ where: { clientEmail: client } }), 0);
  const kinds = (await prisma.giftCardEntry.findMany({ where: { giftCardId: gift.id }, orderBy: { createdAt: "asc" } }))
    .map((entry) => entry.kind);
  assert.deepEqual(kinds, ["issue", "redeem", "restore"]);
});

test("a voucher pays for its own service once and for no other service", async (t) => {
  const { buyer, client, day } = scope(t);
  const { code, gift } = await buy(buyer, { kind: "voucher", serviceKey: "swedish-50", amountCents: undefined });
  assert.equal(gift.initialCents, 9_000);
  assert.equal(gift.serviceTitle, "50 min Swedish Massage");

  await rejects(book(client, day, { serviceKey: "swedish-80", giftCode: code, payment: demoCard }), /voucher is for 50 min Swedish Massage/);
  const appointment = await book(client, day, { giftCode: code });
  assert.equal(appointment.paymentStatus, "paid");
  assert.equal(appointment.giftAppliedCents, 9_000);
  assert.equal((await giftBalance(code!)).state, "redeemed");
  await rejects(book(client, day, { giftCode: code, startsAtLabel: "2:00 PM" }), /already been used/);
  await rejects(buy(buyer, { kind: "voucher", serviceKey: "deep-tissue", amountCents: undefined }), /quoted price/);
  await rejects(buy(buyer, { kind: "voucher", serviceKey: "throwback-thursday", amountCents: undefined }), /only offered on certain days/);
});

test("refunding an appointment returns gift money to the gift, exactly once", async (t) => {
  const { buyer, client, day } = scope(t);
  const { code } = await buy(buyer);
  const appointment = await book(client, day, { giftCode: code, payment: demoCard });

  const refunded = await markAppointmentRefunded(appointment.id);
  assert.equal(refunded.paymentStatus, "refunded");
  assert.equal(refunded.amountPaidCents, 0);
  assert.equal(refunded.giftAppliedCents, 0);
  assert.deepEqual([(await giftBalance(code!)).state, (await giftBalance(code!)).balanceCents], ["active", 5_000]);

  await markAppointmentRefunded(appointment.id);
  assert.equal((await giftBalance(code!)).balanceCents, 5_000, "a second refund must not add money to the gift");
});

test("redemptions racing for one gift card cannot spend more than its balance", async (t) => {
  const { buyer } = scope(t);
  const { code, gift } = await buy(buyer);
  const { ventureId } = await prisma.giftCard.findUniqueOrThrow({ where: { id: gift.id } });
  const results = await Promise.allSettled(Array.from({ length: 6 }, () =>
    prisma.$transaction((tx) => redeemGift(tx, { ventureId, code: code!, serviceKey: "swedish-50", amountDueCents: 2_000 })),
  ));

  const applied = results.flatMap((result) => (result.status === "fulfilled" ? [result.value.appliedCents] : []));
  assert.deepEqual(applied.sort((a, b) => b - a), [2_000, 2_000, 1_000]);
  const row = await prisma.giftCard.findUniqueOrThrow({ where: { id: gift.id }, include: { entries: true } });
  assert.deepEqual([row.balanceCents, row.status], [0, "redeemed"]);
  assert.equal(row.entries.reduce((sum, entry) => sum + entry.amountCents, 0), row.balanceCents, "ledger must match the balance");
});

test("staff can take a gift card at checkout without losing the card reference", async (t) => {
  const { buyer, client, day } = scope(t);
  const { code } = await buy(buyer, { amountCents: 3_000 });
  const appointment = await book(client, day, { payLater: true });

  await rejects(collectAppointmentPayment(appointment.id, { kind: "balance", method: "gift" }), /Enter the gift/);
  const partly = await collectAppointmentPayment(appointment.id, { kind: "balance", method: "gift", giftCode: code! }, "desk@example.com");
  assert.equal(partly.paymentStatus, "deposit");
  assert.equal(partly.amountPaidCents, 3_000);
  assert.equal(partly.giftAppliedCents, 3_000);
  assert.equal(partly.balanceDueCents, 6_000);

  const paid = await collectAppointmentPayment(appointment.id, { kind: "balance", method: "card", card: demoCard });
  assert.equal(paid.paymentStatus, "paid");
  assert.equal(paid.amountPaidCents, 9_000);
  assert.equal(paid.giftAppliedCents, 3_000);
  await rejects(collectAppointmentPayment(appointment.id, { kind: "balance", method: "gift", giftCode: code! }), /nothing left/);

  const report = await spaAppointmentReport({ from: day, to: day });
  assert.ok(report.giftRedeemedCents >= 3_000);
});

test("paid gifts never expire; complimentary gifts may, and expired ones cannot be spent", async (t) => {
  const { buyer, client, day } = scope(t);
  const base = { kind: "card" as const, amountCents: 2_500, recipientName: "Gift Recipient", purchaserEmail: buyer };

  await rejects(issueGift({ ...base, source: "desk", expiresOn: "2047-12-31" }), /can’t expire/);
  await rejects(issueGift({ ...base, source: "complimentary", expiresOn: "2020-01-01" }), /today or later/);

  const sold = await issueGift({ ...base, source: "desk" }, "desk@example.com");
  assert.equal(sold.gift.amountPaidCents, 2_500);
  assert.equal(sold.gift.expiresOn, null);
  assert.equal(sold.gift.issuedBy, "desk@example.com");

  const free = await issueGift({ ...base, source: "complimentary", expiresOn: "2047-12-31" });
  assert.equal(free.gift.amountPaidCents, 0);
  assert.equal(free.gift.purchaserName, "The Pampered Soul");
  await prisma.giftCard.update({ where: { id: free.gift.id }, data: { expiresOn: "2020-01-01" } });
  assert.equal((await giftBalance(free.code!)).state, "expired");
  await rejects(book(client, day, { giftCode: free.code, payment: demoCard }), /expired on 2020-01-01/);
});

test("voiding writes off the balance, and only an unused paid gift can be refunded", async (t) => {
  const { buyer, client, day } = scope(t);
  const used = await buy(buyer, { amountCents: 20_000 });
  await book(client, day, { giftCode: used.code });
  await rejects(voidGift(used.gift.id, { reason: "Buyer asked for money back", refund: true }), /has been used/);

  const voided = await voidGift(used.gift.id, { reason: "Reported stolen" }, "owner@example.com");
  assert.deepEqual([voided.state, voided.balanceCents, voided.refundedCents], ["void", 0, 0]);
  assert.deepEqual(voided.entries.at(-1) && [voided.entries.at(-1)!.kind, voided.entries.at(-1)!.amountCents], ["void", -11_000]);
  await rejects(book(client, day, { giftCode: used.code, startsAtLabel: "3:00 PM", payment: demoCard }), /cancelled/);
  await rejects(voidGift(used.gift.id, { reason: "Buyer asked for money back", refund: true }), /used before it was voided/);

  const unused = await buy(buyer);
  const refunded = await voidGift(unused.gift.id, { reason: "Bought by mistake", refund: true });
  assert.deepEqual([refunded.state, refunded.balanceCents, refunded.refundedCents], ["void", 0, 5_000]);
  const again = await voidGift(unused.gift.id, { reason: "Bought by mistake", refund: true });
  assert.equal(again.entries.filter((entry) => entry.kind === "refund").length, 1);

  const free = await issueGift({ kind: "card", amountCents: 1_000, source: "complimentary", recipientName: "Guest", purchaserEmail: buyer });
  await rejects(voidGift(free.gift.id, { reason: "Issued in error", refund: true }), /nothing to refund/);
});

test("replacing a code kills the old one, and a voucher can become a gift card", async (t) => {
  const { buyer, client, day } = scope(t);
  const bought = await buy(buyer, { kind: "voucher", serviceKey: "swedish-50", amountCents: undefined });
  const replaced = await replaceGiftCode(bought.gift.id, {}, "desk@example.com");
  assert.notEqual(replaced.code, bought.code);
  await rejects(giftBalance(bought.code!), /couldn’t find/);

  const converted = await convertVoucherToCard(bought.gift.id, "owner@example.com");
  assert.deepEqual([converted.kind, converted.balanceCents, converted.serviceKey], ["card", 9_000, null]);
  await rejects(convertVoucherToCard(bought.gift.id), /already a gift card/);

  const appointment = await book(client, day, { serviceKey: "mini-20", giftCode: replaced.code });
  assert.equal(appointment.giftAppliedCents, 4_500);
  assert.equal((await giftBalance(replaced.code!)).balanceCents, 4_500);
});

test("staff can find a gift, return a stranded redemption, and see what is owed to guests", async (t) => {
  const { buyer, client, day } = scope(t);
  const before = await giftSummary();
  const { code, gift } = await buy(buyer, { amountCents: 10_000, recipientEmail: client });
  const appointment = await book(client, day, { giftCode: code });

  for (const query of [buyer, client.toUpperCase(), code!, code!.slice(-4)]) {
    assert.ok((await listGifts({ query })).some((row) => row.id === gift.id), `search by ${query}`);
  }
  const after = await giftSummary();
  assert.equal(after.soldCents - before.soldCents, 10_000);
  assert.equal(after.outstandingCents - before.outstandingCents, 1_000);
  assert.equal(after.redeemedCents - before.redeemedCents, 9_000);

  const redemption = (await listGifts({ query: code })).at(0)!.entries.find((entry) => entry.kind === "redeem")!;
  assert.equal(redemption.returnable, false);
  await rejects(returnUnlinkedRedemption(gift.id, redemption.id), /Refund the appointment/);

  // A booking that vanished leaves a redemption with nothing behind it.
  await prisma.serviceAppointment.delete({ where: { id: appointment.id } });
  const stranded = (await listGifts({ query: code })).at(0)!.entries.find((entry) => entry.kind === "redeem")!;
  assert.equal(stranded.returnable, true);
  const returned = await returnUnlinkedRedemption(gift.id, stranded.id, "owner@example.com");
  assert.equal(returned.balanceCents, 10_000);
  assert.equal((await returnUnlinkedRedemption(gift.id, stranded.id)).balanceCents, 10_000);
});
