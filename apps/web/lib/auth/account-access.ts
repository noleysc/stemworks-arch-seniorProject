import { getSupabaseServiceRoleKey, getSupabaseUrl } from "@/lib/supabase/env";

export async function managedAccountAccess(email: string, id?: string): Promise<{
  auth_id: string | null;
  status: "provisioning" | "pending" | "active" | "revoked";
  session_version: number;
} | null> {
  const url = getSupabaseUrl();
  const key = getSupabaseServiceRoleKey();
  if (!url || !key) return null;
  const response = await fetch(`${url.replace(/\/$/, "")}/rest/v1/rpc/stemworks_account_access`, {
    method: "POST",
    headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ account_email: email.trim().toLowerCase(), account_id: id ?? null }),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Could not verify account access.");
  const records = await response.json();
  if (!Array.isArray(records)) throw new Error("Invalid account access response.");
  return records[0] ?? null;
}
