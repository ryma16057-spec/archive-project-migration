// Server-only: web push (VAPID) notifications, sent with Web Crypto so it runs on the hosting runtime.
import { buildPushPayload } from "@block65/webcrypto-web-push";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { maybe, unwrap } from "./auth.server";

type VapidKeys = { publicKey: string; privateKey: string };

const VAPID_SETTING = "vapid_keys";
const VAPID_SUBJECT = "mailto:wardiya-app@lovable.app";

function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function generateVapidKeys(): Promise<VapidKeys> {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  if (!jwk.d) throw new Error("could not export VAPID key");
  return { publicKey: toBase64Url(raw), privateKey: jwk.d };
}

async function readVapidKeys(): Promise<VapidKeys | null> {
  const row = maybe(
    await supabaseAdmin.from("app_settings").select("value").eq("key", VAPID_SETTING).maybeSingle(),
  );
  if (!row) return null;
  const parsed = JSON.parse(row.value) as Partial<VapidKeys>;
  return parsed.publicKey && parsed.privateKey
    ? { publicKey: parsed.publicKey, privateKey: parsed.privateKey }
    : null;
}

/** Keys are created on first use and kept in the database; the first writer wins. */
export async function getVapidKeys(): Promise<VapidKeys> {
  const existing = await readVapidKeys();
  if (existing) return existing;
  const generated = await generateVapidKeys();
  unwrap(
    await supabaseAdmin
      .from("app_settings")
      .upsert(
        { key: VAPID_SETTING, value: JSON.stringify(generated) },
        { onConflict: "key", ignoreDuplicates: true },
      ),
  );
  return (await readVapidKeys()) ?? generated;
}

export type NotifyTarget = {
  role: "foreman" | "worker" | "stakeholder";
  /** For a foreman target: the foreman's account. */
  accountId?: number;
  workerId?: number;
  stakeholderId?: number;
  shiftId?: number;
  title: string;
  body: string;
};

type Sub = {
  id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
  role: string;
  worker_id: number | null;
  stakeholder_id: number | null;
  account_id: number | null;
};

const SUB_COLUMNS = "id, endpoint, p256dh, auth, role, worker_id, stakeholder_id, account_id";

async function sendToSub(sub: Sub, keys: VapidKeys, title: string, body: string): Promise<void> {
  try {
    const payload = await buildPushPayload(
      { data: { title, body }, options: { ttl: 60 * 60 * 24, urgency: "high" } },
      { endpoint: sub.endpoint, expirationTime: null, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      { subject: VAPID_SUBJECT, publicKey: keys.publicKey, privateKey: keys.privateKey },
    );
    const res = await fetch(sub.endpoint, {
      method: "POST",
      headers: payload.headers,
      body: payload.body,
    });
    if (res.status === 404 || res.status === 410) {
      await supabaseAdmin.from("push_subs").delete().eq("id", sub.id);
    }
  } catch (err) {
    console.error("push send failed", err instanceof Error ? err.message : err);
  }
}

/** Store a notification row per target, then push to that target's devices. */
export async function notify(all: NotifyTarget[]): Promise<void> {
  // A foreman notification always belongs to one foreman's account.
  const targets = all.filter((t) => t.role !== "foreman" || t.accountId !== undefined);
  if (targets.length === 0) return;
  unwrap(
    await supabaseAdmin.from("notifications").insert(
      targets.map((t) => ({
        role: t.role,
        account_id: t.role === "foreman" ? (t.accountId ?? null) : null,
        worker_id: t.workerId ?? null,
        stakeholder_id: t.stakeholderId ?? null,
        shift_id: t.shiftId ?? null,
        title: t.title,
        body: t.body,
      })),
    ),
  );

  const workerIds = targets.flatMap((t) => (t.role === "worker" && t.workerId ? [t.workerId] : []));
  const stakeholderIds = targets.flatMap((t) =>
    t.role === "stakeholder" && t.stakeholderId ? [t.stakeholderId] : [],
  );
  const foremanIds = targets.flatMap((t) => (t.role === "foreman" && t.accountId ? [t.accountId] : []));

  // A worker or partner has one account across many shifts or foremen: push goes to the account's devices.
  const workerAccount = new Map<number, number>();
  if (workerIds.length > 0) {
    const rows = unwrap(
      await supabaseAdmin.from("workers").select("id, account_id").in("id", workerIds),
    );
    for (const r of rows) if (r.account_id) workerAccount.set(r.id, r.account_id);
  }
  const partnerAccount = new Map<number, number>();
  if (stakeholderIds.length > 0) {
    const rows = unwrap(
      await supabaseAdmin.from("stakeholders").select("id, account_id").in("id", stakeholderIds),
    );
    for (const r of rows) if (r.account_id) partnerAccount.set(r.id, r.account_id);
  }
  const accountIds = [
    ...new Set([...foremanIds, ...workerAccount.values(), ...partnerAccount.values()]),
  ];

  const found = new Map<number, Sub>();
  const collect = (rows: Sub[]) => {
    for (const r of rows) found.set(r.id, r);
  };
  if (accountIds.length > 0) {
    collect(
      unwrap(await supabaseAdmin.from("push_subs").select(SUB_COLUMNS).in("account_id", accountIds)),
    );
  }
  if (workerIds.length > 0) {
    collect(
      unwrap(
        await supabaseAdmin
          .from("push_subs")
          .select(SUB_COLUMNS)
          .eq("role", "worker")
          .in("worker_id", workerIds),
      ),
    );
  }
  if (stakeholderIds.length > 0) {
    collect(
      unwrap(
        await supabaseAdmin
          .from("push_subs")
          .select(SUB_COLUMNS)
          .eq("role", "stakeholder")
          .in("stakeholder_id", stakeholderIds),
      ),
    );
  }
  const subs = [...found.values()];
  if (subs.length === 0) return;

  const jobs: { sub: Sub; title: string; body: string }[] = [];
  for (const t of targets) {
    for (const sub of subs) {
      let match = false;
      if (t.role === "foreman") {
        match = sub.role === "foreman" && sub.account_id === t.accountId;
      } else if (t.role === "worker" && t.workerId) {
        const account = workerAccount.get(t.workerId);
        match =
          sub.role === "worker" &&
          (sub.worker_id === t.workerId || (account !== undefined && sub.account_id === account));
      } else if (t.role === "stakeholder" && t.stakeholderId) {
        const account = partnerAccount.get(t.stakeholderId);
        match =
          (sub.role === "stakeholder" && sub.stakeholder_id === t.stakeholderId) ||
          (sub.role === "partner" && account !== undefined && sub.account_id === account);
      }
      if (match) jobs.push({ sub, title: t.title, body: t.body });
    }
  }

  const keys = await getVapidKeys();
  // The runtime allows 6 outbound requests at a time per invocation.
  for (let i = 0; i < jobs.length; i += 6) {
    await Promise.all(jobs.slice(i, i + 6).map((j) => sendToSub(j.sub, keys, j.title, j.body)));
  }
}
