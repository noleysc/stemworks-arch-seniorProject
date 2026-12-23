/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

"use client";

import { useEffect, useState } from "react";

import { Card } from "@/components/ui/card";
import { listRoles, type AppRole } from "@/lib/auth/roles";
import { listVentures, type VentureKey } from "@/lib/auth/ventures";
import { cn } from "@/lib/utils";

type SessionMeta = {
  signedIn?: boolean;
  homeHref?: string;
  staffAuthRequired?: boolean;
  customerSignup?: boolean;
  demoLoginAllowed?: boolean;
  supabaseConfigured?: boolean;
};

export function LoginGate() {
  const [pending, setPending] = useState(false);
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [passwordCreated, setPasswordCreated] = useState(false);
  const [signup, setSignup] = useState(false);
  const [checkEmail, setCheckEmail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [venture, setVenture] = useState<VentureKey | null>(null);
  const [role, setRole] = useState<AppRole | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [meta, setMeta] = useState<SessionMeta>({
    staffAuthRequired: false,
    demoLoginAllowed: true,
    supabaseConfigured: false,
  });
  const ventures = listVentures();
  const roles = venture ? listRoles(venture) : [];
  const showEmailSignIn = !loadingMeta && Boolean(meta.supabaseConfigured || meta.staffAuthRequired);
  const showDemo = !loadingMeta && Boolean(meta.demoLoginAllowed);

  useEffect(() => {
    setPasswordCreated(new URLSearchParams(window.location.search).get("password") === "created");
    const restore = () => setPending(false);
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/v1/session/role", { method: "GET" });
        if (!response.ok) throw new Error("Could not load sign-in options.");
        const payload = (await response.json()) as SessionMeta;
        if (cancelled) return;
        setMeta(payload);
        if (payload.signedIn && payload.homeHref) {
          window.location.assign(payload.homeHref);
          return;
        }
      } catch {
        if (!cancelled) {
          setMeta({
            staffAuthRequired: false,
            demoLoginAllowed: false,
            supabaseConfigured: false,
          });
          setError("Could not load sign-in options. Refresh the page to try again.");
        }
      } finally {
        if (!cancelled) setLoadingMeta(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function post(body: Record<string, unknown>) {
    setError(null);
    setPending(true);
    try {
      const response = await fetch("/api/v1/session/role", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await response.json()) as { homeHref?: string; error?: string; checkEmail?: boolean };
      if (!response.ok) throw new Error(payload.error || "Could not sign in.");
      if (payload.checkEmail) {
        setCheckEmail(true);
        setSignup(false);
        setPassword("");
        setPending(false);
        return;
      }
      window.location.assign(payload.homeHref || "/");
    } catch (err) {
      setPending(false);
      throw err;
    }
  }

  return (
    <Card className={cn(
      "w-full rounded-3xl border-stone-900/10 bg-white/90 p-6 shadow-sm sm:p-8",
      showDemo ? "max-w-2xl" : "max-w-md",
    )}>
      <header>
        <p className="text-xs uppercase tracking-[0.22em] text-stone-500">Stemworks</p>
        <h1 className="mt-2 font-display text-4xl text-stone-950 sm:text-5xl">{signup ? "Customer sign-up" : "Sign in"}</h1>
        {checkEmail && <p role="status" className="mt-3 text-green-800">Check your email for a confirmation link, then sign in. Already registered? Sign in below.</p>}
        {loadingMeta ? (
          <p role="status" className="mt-3 text-sm text-stone-500">Loading sign-in…</p>
        ) : showEmailSignIn || showDemo ? (
          <p className="mt-3 max-w-md text-sm leading-relaxed text-stone-600">
            {showEmailSignIn
              ? "Use your Stemworks account email and password. Public event links still work without an account."
              : "Choose a venture and role for the local demo desk, or enter as app owner."}
          </p>
        ) : null}
      </header>
      {passwordCreated && <p role="status" className="mt-3 text-sm text-green-800">Password saved. Sign in with your new password.</p>}

      {showEmailSignIn ? (
        <form
          className="mt-6 max-w-md space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            void post({ action: signup ? "signup_customer" : "login_staff", email, password,
              fullName: fields.get("fullName"), phone: fields.get("phone") }).catch((err) => {
              setError(err instanceof Error ? err.message : "Could not sign in.");
            });
          }}
        >
          {signup && <>
            <label className="block text-sm">Full name
              <input required name="fullName" autoComplete="name" maxLength={120} className="mt-1 w-full rounded-2xl border px-4 py-3" />
            </label>
            <label className="block text-sm">Phone
              <input required name="phone" type="tel" autoComplete="tel" minLength={7} maxLength={30} className="mt-1 w-full rounded-2xl border px-4 py-3" />
            </label>
          </>}
          <label className="block space-y-1.5">
            <span className="text-[11px] font-medium uppercase tracking-[0.18em] text-stone-500">Email</span>
            <input
              type="email"
              autoComplete="username"
              required
              value={email}
              disabled={pending || !meta.supabaseConfigured}
              onChange={(event) => setEmail(event.target.value)}
              className="w-full rounded-2xl border border-stone-900/15 bg-white px-4 py-3 text-sm text-stone-900 outline-none ring-stone-900/20 focus:ring-2"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-[11px] font-medium uppercase tracking-[0.18em] text-stone-500">Password</span>
            <input
              type="password"
              autoComplete={signup ? "new-password" : "current-password"}
              minLength={signup ? 10 : undefined}
              placeholder={signup ? "At least 10 characters" : undefined}
              required
              value={password}
              disabled={pending || !meta.supabaseConfigured}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full rounded-2xl border border-stone-900/15 bg-white px-4 py-3 text-sm text-stone-900 outline-none ring-stone-900/20 focus:ring-2"
            />
          </label>
          <button
            type="submit"
            disabled={pending || !meta.supabaseConfigured || !email.trim() || !password}
            className={cn(
              "w-full rounded-full bg-stone-950 px-5 py-2.5 text-sm font-medium text-white transition",
              (pending || !meta.supabaseConfigured || !email.trim() || !password) && "opacity-40",
            )}
          >
            {pending ? "Please wait…" : signup ? "Create customer account" : "Sign in"}
          </button>
          {meta.customerSignup && <button type="button" className="text-sm underline" disabled={pending}
            onClick={() => { setSignup(!signup); setError(null); setCheckEmail(false); setPassword(""); }}>
            {signup ? "Back to sign in" : "Create a customer account"}
          </button>}
          {!meta.supabaseConfigured ? (
            <p className="text-sm text-amber-800">Email sign-in hasn’t been configured for this deployment.</p>
          ) : null}
        </form>
      ) : null}

      {showDemo ? (
        <>
          {showEmailSignIn ? (
            <p className="mt-8 border-t border-stone-200 pt-6 text-[11px] font-medium uppercase tracking-[0.18em] text-stone-500">Demo desk</p>
          ) : null}

          <button type="button" disabled={pending} className="mt-4 rounded-full border px-5 py-2 text-sm"
            onClick={() => void post({ action: "login", role: "customer", venture: "pampered_soul" })
              .catch(() => setError("Could not start the customer demo."))}>
            Explore as a demo customer
          </button>
          <section className={cn("space-y-3", showEmailSignIn ? "mt-4" : "mt-6")}>
            <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-stone-500">1 · Venture</p>
            <div className="grid gap-3 sm:grid-cols-3">
              {ventures.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    setVenture(item.key);
                    setRole(null);
                  }}
                  className={cn(
                    "rounded-2xl border px-4 py-4 text-left transition",
                    venture === item.key
                      ? "border-stone-950 bg-stone-950 text-white"
                      : "border-stone-900/10 bg-white/90 text-stone-800 hover:border-stone-900/30",
                  )}
                >
                  <span className="block font-display text-2xl leading-none">{item.shortName}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="mt-8 space-y-3">
            <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-stone-500">2 · Role</p>
            {!venture ? (
              <p className="text-sm text-stone-500">Select a venture first.</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {roles.filter(item => item.key !== "customer").map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    disabled={pending}
                    onClick={() => setRole(item.key)}
                    className={cn(
                      "rounded-2xl border px-4 py-3 text-left transition",
                      role === item.key
                        ? "border-stone-950 bg-stone-950 text-white"
                        : "border-stone-900/10 bg-white/90 text-stone-800 hover:border-stone-900/30",
                    )}
                  >
                    <span className="block text-sm font-medium">{item.label}</span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <button
              type="button"
              disabled={pending || !venture || !role}
              onClick={() => {
                if (!venture || !role) return;
                void post({ action: "login", venture, role }).catch((err) => {
                  setError(err instanceof Error ? err.message : "Could not sign in.");
                });
              }}
              className={cn(
                "rounded-full bg-stone-950 px-5 py-2.5 text-sm font-medium text-white transition",
                (!venture || !role || pending) && "opacity-40",
              )}
            >
              {pending ? "Signing in…" : "Enter this venture"}
            </button>
          </div>

          <div className="mt-8 border-t border-stone-200 pt-6">
            <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-stone-500">App ownership</p>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                void post({ action: "login_app_owner", venture: venture ?? "luminary" }).catch((err) => {
                  setError(err instanceof Error ? err.message : "Could not sign in.");
                });
              }}
              className="mt-4 rounded-full border border-stone-900/20 bg-white px-5 py-2.5 text-sm font-medium text-stone-900 transition hover:border-stone-900/40"
            >
              Enter as Stemworks app owner
            </button>
          </div>
        </>
      ) : null}

      {error ? (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {error}
        </p>
      ) : null}
    </Card>
  );
}
