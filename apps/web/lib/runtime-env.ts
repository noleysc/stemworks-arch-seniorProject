/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

/** True on Vercel builds and serverless runtimes. */
export function isVercelRuntime(): boolean {
  return Boolean(process.env.VERCEL);
}

export function getDatabaseUrl(): string {
  return process.env.DATABASE_URL?.trim() ?? "";
}

export function getDirectUrl(): string {
  return process.env.DIRECT_URL?.trim() ?? "";
}

export function getStripeSecretKey(): string {
  return process.env.STRIPE_SECRET_KEY?.trim() ?? "";
}

export function getStripePublishableKey(): string {
  return process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() ?? "";
}

export function isStripeConfigured(): boolean {
  return Boolean(getStripeSecretKey());
}

export function isStripePublishableConfigured(): boolean {
  return Boolean(getStripePublishableKey());
}

/** Hosted desk should charge through Stripe test/live keys, never the local card stub. */
export function requireStripeForHostedCharges(): boolean {
  return isVercelRuntime() || process.env.FORCE_STRIPE_CHARGES === "1";
}

export function databaseLooksLikePostgres(url = getDatabaseUrl()): boolean {
  return /^postgres(ql)?:\/\//i.test(url);
}

export type RuntimeKeyStatus = {
  vercel: boolean;
  database: "postgres" | "sqlite" | "missing";
  directUrl: boolean;
  supabaseUrl: boolean;
  supabaseAnon: boolean;
  supabaseService: boolean;
  stripeSecret: boolean;
  stripePublishable: boolean;
  paymentMode: "stripe" | "demo";
};

export function runtimeKeyStatus(input?: {
  supabaseUrl?: string;
  supabaseAnon?: string;
  supabaseService?: string;
}): RuntimeKeyStatus {
  const databaseUrl = getDatabaseUrl();
  const stripeSecret = isStripeConfigured();
  return {
    vercel: isVercelRuntime(),
    database: !databaseUrl
      ? "missing"
      : databaseLooksLikePostgres(databaseUrl)
        ? "postgres"
        : "sqlite",
    directUrl: Boolean(getDirectUrl()),
    supabaseUrl: Boolean(
      input?.supabaseUrl ?? process.env.NEXT_PUBLIC_SUPABASE_URL?.trim(),
    ),
    supabaseAnon: Boolean(
      input?.supabaseAnon ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim(),
    ),
    supabaseService: Boolean(
      input?.supabaseService ?? process.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
    ),
    stripeSecret,
    stripePublishable: isStripePublishableConfigured(),
    paymentMode: stripeSecret ? "stripe" : "demo",
  };
}
