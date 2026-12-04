import { redirect } from "next/navigation";
import { unsubscribeMarketing } from "@/lib/experiences/marketing";
import { unsubscribeSecretFor, verifyUnsubscribeToken } from "@/lib/experiences/messaging-config";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function UnsubscribePage({ params, searchParams }: { params: { token: string }; searchParams: { done?: string; desk?: string } }) {
  const { token } = params;
  const desk = searchParams.desk === "jade" ? "jade" : "pampered_soul";
  const secret = unsubscribeSecretFor(desk);
  const valid = Boolean(secret && verifyUnsubscribeToken(token, secret));
  async function unsubscribe() {
    "use server";
    const done = await unsubscribeMarketing(token, desk);
    redirect(`/unsubscribe/marketing/${token}?done=${done ? "yes" : "missing"}${desk === "jade" ? "&desk=jade" : ""}`);
  }
  return <main className="mx-auto max-w-lg px-5 py-14">
    <h1 className="font-display text-4xl">Email preferences</h1>
    {valid && searchParams.done === "yes" ? <p className="mt-4">You’re unsubscribed from this vendor’s marketing emails. You’ll still receive updates about events you’ve booked.</p>
      : valid && searchParams.done !== "missing" ? <form action={unsubscribe} className="mt-4 space-y-4"><p>Stop marketing emails from the vendor that sent you this link.</p><button className="rounded-lg bg-stone-950 px-4 py-2.5 text-sm text-white">Unsubscribe</button></form>
      : <p className="mt-4">This unsubscribe link is no longer available.</p>}
  </main>;
}
