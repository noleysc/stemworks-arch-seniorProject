"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { InviteRole, listPeople } from "@/lib/auth/accounts";
import { getVenture, listVentures, type VentureKey } from "@/lib/auth/ventures";

type PeopleData = Awaited<ReturnType<typeof listPeople>>;
type Person = PeopleData["people"][number];

const labels = {
  app_owner: "App Owner", owner: "Business Owner", manager: "Business Manager",
  employee: "Employee", vendor: "Vendor", customer: "Customer",
};
const selectClass = "block w-full rounded-md border bg-white p-2 text-sm";

async function accountRequest(body?: object) {
  const response = await fetch("/api/v1/people", body ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  } : { cache: "no-store" });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "Could not load People.");
  return data;
}

export function People({ activeVenture }: { activeVenture: VentureKey }) {
  const [data, setData] = useState<PeopleData | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<InviteRole | "">("");
  const [venture, setVenture] = useState(activeVenture);
  const [secret, setSecret] = useState<{ id: string; password: string } | null>(null);
  const [confirmRemoval, setConfirmRemoval] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    void accountRequest().then(setData).catch((failure) => setError(failure.message));
  }, []);

  async function run(operation: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await operation();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not update People.");
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    const updated: PeopleData = await accountRequest();
    setData(updated);
    setSecret((previous) => updated.people.some((person) => person.id === previous?.id && person.canReveal) ? previous : null);
  }

  function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!role || !data) return;
    void run(async () => {
      const result = await accountRequest({
        action: "invite", role, email, venture: role === "app_owner" ? undefined : data.venture ?? venture,
      });
      setEmail("");
      setSecret(null);
      await refresh();
      const password = await accountRequest({ action: "reveal", id: result.id });
      setSecret({ id: result.id, password: password.password });
      setNotice("Invitation ready. Copy the temporary password and share it privately.");
    });
  }

  function show(person: Person) {
    return (
      <li key={person.id} className="space-y-3 border-t py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="break-all font-medium">{person.email}</p>
            <p className="text-sm text-stone-600">
              {labels[person.role]}{person.role !== "app_owner" && ` · ${getVenture(person.venture).shortName}`}
            </p>
            {person.status === "provisioning" && <p className="text-sm text-stone-600">Setup incomplete. Submit the same invite to retry.</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {person.canReveal && (
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => {
                if (secret?.id === person.id) return setSecret(null);
                void run(async () => {
                  const result = await accountRequest({ action: "reveal", id: person.id });
                  setSecret({ id: person.id, password: result.password });
                });
              }}>{secret?.id === person.id ? "Hide password" : "Reveal temporary password"}</Button>
            )}
            {person.canDelegate && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={person.managePeople} disabled={busy} onChange={(event) => {
                  const enabled = event.target.checked;
                  void run(async () => {
                    await accountRequest({ action: "delegate", id: person.id, enabled });
                    await refresh();
                  });
                }} />
                Can manage Employees and Vendors
              </label>
            )}
            {person.canRemove && confirmRemoval !== person.id && (
              <Button type="button" size="sm" variant="outline" disabled={busy}
                onClick={() => setConfirmRemoval(person.id)}>
                {person.status === "revoked" ? "Retry Supabase removal" : "Remove access"}
              </Button>
            )}
          </div>
        </div>
        {secret?.id === person.id && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg bg-stone-100 p-3">
            <code aria-label="Temporary password" className="select-all tracking-widest">{secret.password}</code>
            <Button type="button" size="sm" variant="outline" onClick={() => void run(async () => {
              await navigator.clipboard.writeText(secret.password);
              setNotice("Temporary password copied.");
            })}>Copy</Button>
          </div>
        )}
        {confirmRemoval === person.id && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-stone-100 p-3">
            <p className="text-sm">Remove access for {person.email}?</p>
            <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={() => void run(async () => {
              setSecret(null);
              setConfirmRemoval(null);
              try {
                await accountRequest({ action: "remove", id: person.id });
                setNotice("Account access removed.");
              } finally {
                await refresh();
              }
            })}>Confirm removal</Button>
            <Button type="button" size="sm" variant="outline" disabled={busy}
              onClick={() => setConfirmRemoval(null)}>Cancel</Button>
          </div>
        )}
      </li>
    );
  }

  const groups = [
    { heading: "Pending setup", people: data?.people.filter(({ status }) => status === "pending" || status === "provisioning") },
    { heading: "Active accounts", people: data?.people.filter(({ status }) => status === "active") },
    { heading: "Removed accounts", people: data?.people.filter(({ status }) => status === "revoked") },
  ];
  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between gap-3">
        <h1 className="font-display text-4xl">People</h1>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void run(refresh)}>Refresh</Button>
      </header>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="text-sm text-stone-700">{notice}</p>}
      {!data && !error && <p role="status">Loading accounts…</p>}
      {data && (
        <>
          <form onSubmit={invite} className="space-y-4 rounded-2xl border bg-white p-5">
            <h2 className="font-display text-2xl">Invite someone</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="space-y-1 text-sm">Email
                <Input type="email" value={email} required disabled={busy} onChange={(event) => setEmail(event.target.value)} />
              </label>
              <label className="space-y-1 text-sm">Role
                <select required value={role} disabled={busy} className={selectClass}
                  onChange={(event) => setRole(event.target.value as InviteRole)}>
                  <option value="">Choose a role</option>
                  {data.roles.map((option) => <option key={option} value={option}>{labels[option]}</option>)}
                </select>
              </label>
              {role !== "app_owner" && (
                <label className="space-y-1 text-sm">Venture
                  <select value={data.venture ?? venture} disabled={busy || Boolean(data.venture)} className={selectClass}
                    onChange={(event) => setVenture(event.target.value as VentureKey)}>
                    {listVentures().map((item) => <option key={item.key} value={item.key}>{item.name}</option>)}
                  </select>
                </label>
              )}
            </div>
            <Button type="submit" disabled={busy || !role}>Create invitation</Button>
          </form>
          {groups.map(({ heading, people }) => (
            <section key={heading} className="rounded-2xl border bg-white p-5">
              <h2 className="mb-3 font-display text-2xl">{heading}</h2>
              {people?.length ? <ul>{people.map(show)}</ul> : <p className="text-sm text-stone-600">No accounts.</p>}
            </section>
          ))}
        </>
      )}
    </div>
  );
}
