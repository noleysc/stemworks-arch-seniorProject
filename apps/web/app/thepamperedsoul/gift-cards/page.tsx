/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import Link from "next/link";

import { GiftCardDesk } from "@/components/experiences/gift-card-desk";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { canOperateVenture, getDemoSession } from "@/lib/auth/session";
import { getSpaAppearance } from "@/lib/experiences/appearance";
import { canManageGiftMoney } from "@/lib/experiences/gift-card-access";
import { giftSummary, listGifts } from "@/lib/experiences/gift-cards";

export const dynamic = "force-dynamic";

export default async function GiftCardsPage({ searchParams }: { searchParams?: { q?: string | string[] } }) {
  const session = getDemoSession();
  const raw = searchParams?.q;
  const query = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? "";

  const header = (
    <PageHeader
      title="Gift cards"
      titleClassName="text-slate-950"
      description="Sell gift cards and vouchers at the desk, look up a balance, and fix problems. To take a gift as payment, open the appointment in Bookings and choose Gift card / voucher."
      actions={(
        <>
          <Button asChild variant="outline"><Link href="/thepamperedsoul/bookings">Bookings</Link></Button>
          <Button asChild variant="outline"><Link href="/gift" target="_blank">Open gift shop</Link></Button>
        </>
      )}
    />
  );

  if (!canOperateVenture(session, "pampered_soul")) {
    return (
      <div className="space-y-8">
        {header}
        <p className="rounded-2xl border border-slate-900/10 bg-white p-5 text-sm text-slate-800">
          Sign in to the spa desk to manage gift cards. Gift balances are money, so this page is never open without a
          login. <Link href="/login" className="underline underline-offset-4">Sign in</Link>
        </p>
      </div>
    );
  }

  const canManageMoney = canManageGiftMoney(session);
  const [appearance, gifts, summary] = await Promise.all([
    getSpaAppearance(),
    listGifts({ query }),
    canManageMoney ? giftSummary() : null,
  ]);

  return (
    <div className="space-y-8">
      {header}
      <GiftCardDesk
        brandName={appearance.brandName}
        gifts={gifts}
        summary={summary}
        canManageMoney={canManageMoney}
        query={query}
      />
    </div>
  );
}
