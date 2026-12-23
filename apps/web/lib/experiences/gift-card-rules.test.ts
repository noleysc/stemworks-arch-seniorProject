/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import assert from "node:assert/strict";
import test from "node:test";

import {
  formatGiftCode,
  giftAmountError,
  giftAmountToCents,
  giftCoverage,
  giftState,
  maskedGiftCode,
  normalizeGiftCode,
  type GiftSnapshot,
} from "@/lib/experiences/gift-card-rules";

const TODAY = "2047-03-05";
const card = (overrides: Partial<GiftSnapshot> = {}): GiftSnapshot => ({
  kind: "card", status: "active", balanceCents: 5_000, serviceKey: null, serviceTitle: null, expiresOn: null, ...overrides,
});
const voucher = (overrides: Partial<GiftSnapshot> = {}): GiftSnapshot => card({
  kind: "voucher", balanceCents: 9_000, serviceKey: "swedish-50", serviceTitle: "50 min Swedish Massage", ...overrides,
});

test("gift codes survive being retyped with different spacing, case, and prefix", () => {
  const body = "ABCD2345EFGH6789";
  assert.equal(formatGiftCode(body), "GIFT-ABCD-2345-EFGH-6789");
  for (const typed of ["GIFT-ABCD-2345-EFGH-6789", "gift abcd 2345 efgh 6789", "abcd2345efgh6789", " ABCD-2345-EFGH-6789 "]) {
    assert.equal(normalizeGiftCode(typed), body, typed);
  }
  assert.equal(maskedGiftCode("6789"), "GIFT-····-····-····-6789");
});

test("text that cannot be a gift code is rejected instead of guessed at", () => {
  for (const typed of ["", null, "GIFT-ABCD", "ABCD2345EFGH678", "ABCD2345EFGH67890", "ABCD2345EFGH678O", "ABCD2345EFGH6781", "SA-2026-0001"]) {
    assert.equal(normalizeGiftCode(typed), null, String(typed));
  }
});

test("a gift card pays what it can and keeps the rest", () => {
  assert.deepEqual(giftCoverage(card(), { serviceKey: "swedish-50", amountDueCents: 9_000 }, TODAY), {
    ok: true, appliedCents: 5_000, debitCents: 5_000, remainingDueCents: 4_000, balanceAfterCents: 0,
  });
  assert.deepEqual(giftCoverage(card({ balanceCents: 20_000 }), { serviceKey: "swedish-50", amountDueCents: 9_000 }, TODAY), {
    ok: true, appliedCents: 9_000, debitCents: 9_000, remainingDueCents: 0, balanceAfterCents: 11_000,
  });
});

test("a voucher covers its own service in full, even after a price change, and nothing else", () => {
  assert.deepEqual(giftCoverage(voucher(), { serviceKey: "swedish-50", amountDueCents: 9_500 }, TODAY), {
    ok: true, appliedCents: 9_500, debitCents: 9_000, remainingDueCents: 0, balanceAfterCents: 0,
  });
  const other = giftCoverage(voucher(), { serviceKey: "swedish-80", amountDueCents: 15_000 }, TODAY);
  assert.equal(other.ok, false);
  assert.match(other.ok ? "" : other.reason, /50 min Swedish Massage/);
});

test("used, expired, voided, and unpaid gifts cannot be spent", () => {
  const target = { serviceKey: "swedish-50", amountDueCents: 9_000 };
  assert.equal(giftState(card({ balanceCents: 0 }), TODAY), "redeemed");
  assert.equal(giftState(card({ expiresOn: "2047-03-04" }), TODAY), "expired");
  assert.equal(giftState(card({ expiresOn: TODAY }), TODAY), "active");
  assert.equal(giftState(card({ status: "void" }), TODAY), "void");
  assert.equal(giftState(card({ status: "payment_processing" }), TODAY), "pending");
  for (const gift of [card({ balanceCents: 0 }), card({ expiresOn: "2047-03-04" }), card({ status: "void" }), card({ status: "payment_failed" })]) {
    assert.equal(giftCoverage(gift, target, TODAY).ok, false);
  }
  assert.equal(giftCoverage(card(), { serviceKey: "swedish-50", amountDueCents: 0 }, TODAY).ok, false);
});

test("gift amounts are read as dollars and kept inside the allowed range", () => {
  assert.equal(giftAmountToCents("75"), 7_500);
  assert.equal(giftAmountToCents("$75.5"), 7_550);
  assert.equal(giftAmountToCents("1,000.00"), 100_000);
  assert.equal(giftAmountToCents("75.555"), null);
  assert.equal(giftAmountToCents("-5"), null);
  assert.equal(giftAmountError(7_500), null);
  assert.match(giftAmountError(500) ?? "", /start at/);
  assert.match(giftAmountError(100_001) ?? "", /up to/);
  assert.match(giftAmountError(null) ?? "", /dollars/);
});
