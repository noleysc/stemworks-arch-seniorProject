import assert from "node:assert/strict";
import test from "node:test";

import { parsePendingPaymentRef, pendingPaymentRef } from "@/lib/experiences/rsvp";

test("pending Stripe retries retain both the idempotency key and original PaymentMethod", () => {
  const ref = pendingPaymentRef(
    "9d3e745a-b607-4f90-bd0e-79b9ab643712",
    { paymentMethodId: "pm_original_card" },
  );
  assert.equal(ref, "request:9d3e745a-b607-4f90-bd0e-79b9ab643712:pm_original_card");
  assert.deepEqual(parsePendingPaymentRef(ref), {
    requestId: "9d3e745a-b607-4f90-bd0e-79b9ab643712",
    paymentMethodId: "pm_original_card",
  });
});

test("demo pending refs remain recoverable without storing card data", () => {
  const ref = pendingPaymentRef("demo-request", {
    cardholderName: "Demo Guest",
    cardNumber: "4242424242424242",
    expMonth: 12,
    expYear: 2099,
    cvc: "123",
  });
  assert.equal(ref, "request:demo-request");
  assert.deepEqual(parsePendingPaymentRef(ref), {
    requestId: "demo-request",
    paymentMethodId: null,
  });
  assert.doesNotMatch(ref, /4242|123/);
});
