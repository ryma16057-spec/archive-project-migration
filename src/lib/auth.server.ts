// Server-only sign-in helpers: hashing, attempt limits and cookie sessions.
import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

import { supabaseAdmin } from "@/integrations/supabase/client.server";

export const SESSION_COOKIE = "wardiya_sid";
const SESSION_MAX_AGE = 60 * 60 * 24 * 180;

export const STAKEHOLDER_CODE_LENGTH = 12;

export function json(data: unknown, status = 200, headers?: Record<string, string>): Response {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", ...(headers ?? {}) },
  });
}

export function unauthorized(): Response {
  return json({ error: "غير مصرح" }, 401);
}

export function tooManyAttempts(): Response {
  return json({ error: "محاولات كتيرة — استنى شوية وجرّب تاني" }, 429);
}

/** Cross-site pages cannot send JSON without a preflight, which this app never answers. */
export function isJsonRequest(request: Request): boolean {
  return (request.headers.get("content-type") ?? "").toLowerCase().includes("application/json");
}

export function clientAddress(request: Request): string {
  return request.headers.get("cf-connecting-ip") ?? "none";
}

type DbResult = { data: unknown; error: { message: string } | null };

/** Rows of a query that must return data; throws on a database error. */
export function unwrap<R extends DbResult>(res: R): NonNullable<R["data"]> {
  if (res.error) throw new Error(res.error.message);
  return res.data as NonNullable<R["data"]>;
}

/** Result of a maybeSingle() query: the row, or null when there is none. */
export function maybe<R extends DbResult>(res: R): R["data"] {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

export function randomDigits(length: number): string {
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += String(b % 10);
  return out;
}

export function normalizePhone(phone: string): string {
  let clean = phone.replace(/[^0-9+]/g, "");
  if (clean.startsWith("+249")) clean = "0" + clean.slice(4);
  else if (clean.startsWith("249")) clean = "0" + clean.slice(3);
  return clean;
}

function scryptAsync(secret: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(secret, salt, 32, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

/** Salted slow hash for a person's own password. */
export async function hashSecret(secret: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(secret, salt);
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifySecret(secret: string, stored: string): Promise<boolean> {
  const [scheme, saltB64, keyB64] = stored.split("$");
  if (scheme !== "scrypt" || !saltB64 || !keyB64) return false;
  const expected = Buffer.from(keyB64, "base64");
  const actual = await scryptAsync(secret, Buffer.from(saltB64, "base64"));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** Keyed hash for generated access codes, so a code can be looked up without storing it. */
export function hashCode(code: string): string {
  const pepper = process.env["CODE_PEPPER"];
  if (!pepper) throw new Error("CODE_PEPPER is not set");
  return createHmac("sha256", pepper).update(`wardiya::${code}`).digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

// ---- attempt limits -------------------------------------------------------

async function take(key: string, limit: number, window: string): Promise<boolean> {
  const res = await supabaseAdmin.rpc("take_sign_in_attempt", {
    _key: key,
    _limit: limit,
    _window: window,
  });
  return !res.error && res.data === true;
}

export type AttemptKeys = { first: string; second: string; shared: boolean };

/** Takes one attempt for a person's password. False means: refuse without checking. */
export async function takePersonAttempt(id: string, address: string): Promise<AttemptKeys | null> {
  const keys = { first: `person:${id}:${address}`, second: `person:${id}`, shared: false };
  if (!(await take(keys.first, 5, "15 minutes"))) return null;
  if (!(await take(keys.second, 50, "1 hour"))) return null;
  return keys;
}

/** Takes one attempt for a secret that is not tied to a typed name. */
export async function takeSharedAttempt(name: string, address: string): Promise<AttemptKeys | null> {
  const keys = { first: `shared:${name}:${address}`, second: `shared:${name}`, shared: true };
  if (!(await take(keys.first, 30, "15 minutes"))) return null;
  if (!(await take(keys.second, 3000, "1 hour"))) return null;
  return keys;
}

/** After a correct secret: only wrong secrets may use up a limit. */
export async function releaseAttempts(keys: AttemptKeys): Promise<void> {
  if (keys.shared) {
    await supabaseAdmin.from("sign_in_attempts").delete().eq("key", keys.first);
    await supabaseAdmin.rpc("return_sign_in_attempt", { _key: keys.second });
  } else {
    await supabaseAdmin.from("sign_in_attempts").delete().in("key", [keys.first, keys.second]);
  }
}

// ---- settings -------------------------------------------------------------

export async function getSetting(key: string): Promise<string | null> {
  const row = maybe(
    await supabaseAdmin.from("app_settings").select("value").eq("key", key).maybeSingle(),
  );
  return row?.value ?? null;
}

// ---- sessions -------------------------------------------------------------

export type SessionRow = {
  id: number;
  // "partner" signs in by phone; "stakeholder" is the older sign-in by a generated code.
  role: "foreman" | "worker" | "stakeholder" | "partner";
  accountId: number | null;
  workerId: number | null;
  stakeholderId: number | null;
  shiftId: number | null;
};

function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function cookieAttributes(maxAge: number): string {
  // SameSite=None + Partitioned so the session also works inside an embedded preview.
  return `Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None; Partitioned`;
}

function readToken(request: Request): string | null {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SESSION_COOKIE) return rest.join("=") || null;
  }
  return null;
}

export async function getSession(request: Request): Promise<SessionRow | null> {
  const token = readToken(request);
  if (!token) return null;
  const row = maybe(
    await supabaseAdmin
      .from("sessions")
      .select("id, role, account_id, worker_id, stakeholder_id, shift_id, session_version")
      .eq("token_hash", tokenHash(token))
      .maybeSingle(),
  );
  if (!row) return null;
  if (
    row.role !== "foreman" &&
    row.role !== "worker" &&
    row.role !== "stakeholder" &&
    row.role !== "partner"
  ) {
    return null;
  }

  // A session ends when the person's secret changes or the person is removed.
  if (row.account_id !== null) {
    const account = maybe(
      await supabaseAdmin
        .from("accounts")
        .select("session_version, role")
        .eq("id", row.account_id)
        .maybeSingle(),
    );
    if (!account || account.session_version !== row.session_version) return null;
    if (account.role !== row.role) return null;
  } else if (row.stakeholder_id !== null) {
    const st = maybe(
      await supabaseAdmin
        .from("stakeholders")
        .select("session_version")
        .eq("id", row.stakeholder_id)
        .maybeSingle(),
    );
    if (!st || st.session_version !== row.session_version) return null;
  } else {
    return null;
  }

  return {
    id: row.id,
    role: row.role,
    accountId: row.account_id,
    workerId: row.worker_id,
    stakeholderId: row.stakeholder_id,
    shiftId: row.shift_id,
  };
}

/** Stores a new session and returns the Set-Cookie value for it. */
export async function createSession(input: {
  role: SessionRow["role"];
  sessionVersion: number;
  accountId?: number | null;
  workerId?: number | null;
  stakeholderId?: number | null;
  shiftId?: number | null;
}): Promise<string> {
  const token = randomBytes(32).toString("hex");
  unwrap(
    await supabaseAdmin.from("sessions").insert({
      token_hash: tokenHash(token),
      role: input.role,
      session_version: input.sessionVersion,
      account_id: input.accountId ?? null,
      worker_id: input.workerId ?? null,
      stakeholder_id: input.stakeholderId ?? null,
      shift_id: input.shiftId ?? null,
    }),
  );
  return `${SESSION_COOKIE}=${token}; ${cookieAttributes(SESSION_MAX_AGE)}`;
}

export async function endSession(request: Request): Promise<string> {
  const token = readToken(request);
  if (token) {
    await supabaseAdmin.from("sessions").delete().eq("token_hash", tokenHash(token));
  }
  return `${SESSION_COOKIE}=; ${cookieAttributes(0)}`;
}
