/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { formatMoney } from "@/lib/money";
import { EVENT_DESKS } from "@/lib/experiences/event-desks";
import { giftKindLabel } from "@/lib/experiences/gift-card-rules";
import { sendViaGmail } from "@/lib/experiences/gmail-smtp";
import { emailConfig } from "@/lib/experiences/messaging-config";

export type GiftEmail = {
  to: string;
  code: string;
  kind: string;
  valueCents: number;
  serviceTitle: string | null;
  recipientName: string;
  purchaserName: string;
  message: string | null;
  expiresOn: string | null;
  replaced?: boolean;
};

const oneLine = (value: string) => value.replace(/[\r\n]+/g, " ").trim();

export function giftEmailContent(gift: GiftEmail, origin: string) {
  const spa = EVENT_DESKS.pampered_soul.name;
  const what = gift.kind === "voucher" && gift.serviceTitle
    ? `a gift voucher for ${gift.serviceTitle}`
    : `a ${formatMoney(gift.valueCents)} gift card`;
  // A desk sale with no buyer named is recorded as bought by the recipient.
  const selfBought = gift.purchaserName.trim().toLowerCase() === gift.recipientName.trim().toLowerCase();
  const lines = [
    `Hi ${oneLine(gift.recipientName)},`,
    "",
    gift.replaced
      ? `Here is the new code for your ${spa} ${giftKindLabel(gift.kind).toLowerCase()}. Your earlier code no longer works.`
      : selfBought
        ? `Here is your ${what.replace(/^a /, "")} at ${spa}.`
        : `${oneLine(gift.purchaserName)} sent you ${what} at ${spa}.`,
    ...(gift.message && !gift.replaced ? ["", `"${gift.message.trim()}"`] : []),
    "",
    `Your gift code: ${gift.code}`,
    "",
    `Book at ${origin}/book and enter the code at checkout, or give it to the front desk.`,
    gift.kind === "voucher"
      ? "This voucher covers the named service in full and is used in one visit."
      : "Any balance you don't use stays on the card for next time.",
    gift.expiresOn ? `This complimentary gift expires on ${gift.expiresOn}.` : "This gift does not expire and carries no fees.",
    "Treat this code like cash: anyone who has it can use it.",
  ];
  return {
    senderName: spa,
    to: [gift.to],
    subject: oneLine(
      gift.replaced ? `Your new gift code for ${spa}`
        : selfBought ? `Your gift code for ${spa}`
          : `${gift.purchaserName} sent you a gift from ${spa}`,
    ),
    text: lines.join("\n"),
  };
}

/**
 * Sends the gift code right away. The code is never stored, so it cannot be queued for the worker.
 * Returns false when live email is not configured or the send fails; the caller still shows the code.
 */
export async function sendGiftEmail(gift: GiftEmail): Promise<boolean> {
  const config = emailConfig("pampered_soul");
  if (!config || config.provider === "demo") return false;
  const email = giftEmailContent(gift, config.origin);
  try {
    if (config.provider === "gmail") {
      await sendViaGmail(config, email);
      return true;
    }
    const { senderName, ...rest } = email;
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      signal: AbortSignal.timeout(5_000),
      headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ...rest, from: `${senderName.replace(/[\r\n<>"]/g, " ").trim()} <${config.from}>` }),
    });
    return response.ok;
  } catch {
    return false;
  }
}
