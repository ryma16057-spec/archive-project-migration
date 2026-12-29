// Server-only request handlers behind /api/*. Every handler checks the session itself.
import { z } from "zod";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  STAKEHOLDER_CODE_LENGTH,
  clientAddress,
  createSession,
  endSession,
  getSession,
  hashCode,
  hashSecret,
  isJsonRequest,
  json,
  maybe,
  normalizePhone,
  randomDigits,
  releaseAttempts,
  takePersonAttempt,
  takeSharedAttempt,
  tooManyAttempts,
  unauthorized,
  unwrap,
  verifySecret,
  type SessionRow,
} from "./auth.server";
import {
  WORKER_MIN_PASSWORD,
  addPartnerSchema,
  authBodySchema,
  personName,
  workerBodySchema,
  type AuthBody,
} from "./credentials";
import { getVapidKeys, notify, type NotifyTarget } from "./push.server";
import {
  ALREADY_IN_SHIFT,
  JOIN_NOTICE_TITLE,
  STAGES,
  STAGE_LABELS,
  STAKEHOLDER_LABELS,
  WORKER_TEAMS,
  joinNoticeBody,
  nextStage,
} from "./shared";

const db = supabaseAdmin;
const WRONG_LOGIN = "رقم التلفون أو كلمة السر غلط";

async function readJson(request: Request): Promise<unknown | undefined> {
  if (!isJsonRequest(request)) return undefined;
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

function serverError(label: string, err: unknown): Response {
  console.error(label, err instanceof Error ? err.message : err);
  return json({ error: "صار خطأ بالسيرفر" }, 500);
}

// ---------------------------------------------------------------- /api/auth

async function authHandle(body: AuthBody, request: Request): Promise<Response> {
  const address = clientAddress(request);

  if (body.action === "status") return json({ foremanCodeSet: true });

  if (body.action === "logout") {
    return json({ ok: true }, 200, { "Set-Cookie": await endSession(request) });
  }

  if (body.action === "foreman-login") {
    const phone = normalizePhone(body.phone);
    const keys = await takePersonAttempt(phone, address);
    if (!keys) return tooManyAttempts();
    const account = maybe(
      await db.from("accounts").select("*").eq("phone", phone).maybeSingle(),
    );
    if (!account || account.role !== "foreman" || !(await verifySecret(body.pin, account.pin_hash))) {
      return json({ error: WRONG_LOGIN }, 401);
    }
    await releaseAttempts(keys);
    const cookie = await createSession({
      role: "foreman",
      accountId: account.id,
      sessionVersion: account.session_version,
    });
    return json({ token: "cookie", role: "foreman", phone: account.phone }, 200, {
      "Set-Cookie": cookie,
    });
  }

  if (body.action === "foreman-register") {
    // Open sign-up: any foreman registers with a phone and password. Each foreman only ever
    // sees his own shifts, stakeholders and notifications.
    const keys = await takeSharedAttempt("foreman-signup", address);
    if (!keys) return tooManyAttempts();
    const phone = normalizePhone(body.phone);
    const existing = maybe(
      await db.from("accounts").select("id").eq("phone", phone).maybeSingle(),
    );
    if (existing) {
      return json({ error: "الرقم ده مسجل قبل كده — ادخل بكلمة السر" }, 409);
    }
    const account = unwrap(
      await db
        .from("accounts")
        .insert({ phone, name: body.name, pin_hash: await hashSecret(body.pin), role: "foreman" })
        .select("*")
        .single(),
    );
    const cookie = await createSession({
      role: "foreman",
      accountId: account.id,
      sessionVersion: account.session_version,
    });
    return json({ token: "cookie", role: "foreman", phone: account.phone }, 200, {
      "Set-Cookie": cookie,
    });
  }

  if (body.action === "stakeholder-login") {
    const keys = await takeSharedAttempt("stakeholder", address);
    if (!keys) return tooManyAttempts();
    const stakeholder = maybe(
      await db.from("stakeholders").select("*").eq("code_hash", hashCode(body.code)).maybeSingle(),
    );
    if (!stakeholder) {
      return json({ error: "الكود غلط، اطلب الكود من رئيس الكلة" }, 401);
    }
    await releaseAttempts(keys);
    const cookie = await createSession({
      role: "stakeholder",
      stakeholderId: stakeholder.id,
      sessionVersion: stakeholder.session_version,
    });
    return json({ token: "cookie", role: "stakeholder" }, 200, { "Set-Cookie": cookie });
  }

  // worker-login / partner-login: one account per phone. The first password typed becomes the
  // person's own. Shifts and foremen are linked to the account, never typed again at sign-in.
  const role = body.action === "worker-login" ? "worker" : "partner";
  const phone = normalizePhone(body.phone);
  const keys = await takePersonAttempt(phone, address);
  if (!keys) return tooManyAttempts();

  let account = maybe(await db.from("accounts").select("*").eq("phone", phone).maybeSingle());
  if (account) {
    if (account.role !== role) {
      return json({ error: "الرقم ده مسجل بنوع حساب تاني" }, 403);
    }
    if (!(await verifySecret(body.pin, account.pin_hash))) {
      return json({ error: "كلمة السر غلط" }, 401);
    }
  } else {
    if (body.pin.length < WORKER_MIN_PASSWORD) {
      return json({ error: `كلمة السر لازم تكون ${WORKER_MIN_PASSWORD} خانات على الأقل` }, 400);
    }
    account = unwrap(
      await db
        .from("accounts")
        .insert({ phone, pin_hash: await hashSecret(body.pin), role })
        .select("*")
        .single(),
    );
  }
  await releaseAttempts(keys);

  if (role === "worker") await linkListedWorkers(account.id, phone);
  else await linkPartner(account.id, phone);

  const cookie = await createSession({
    role,
    accountId: account.id,
    sessionVersion: account.session_version,
  });
  return json({ token: "cookie", role }, 200, { "Set-Cookie": cookie });
}

/** Worker rows a foreman listed by phone become this account's, at most one per shift. */
async function linkListedWorkers(accountId: number, phone: string): Promise<void> {
  const listed = unwrap(
    await db
      .from("workers")
      .select("id, shift_id")
      .eq("phone", phone)
      .is("account_id", null)
      .order("id")
      .limit(200),
  );
  if (listed.length === 0) return;
  const mine = unwrap(
    await db.from("workers").select("shift_id").eq("account_id", accountId).limit(2000),
  );
  const taken = new Set(mine.map((w) => w.shift_id));
  for (const w of listed) {
    if (taken.has(w.shift_id)) continue;
    taken.add(w.shift_id);
    await db.from("workers").update({ account_id: accountId }).eq("id", w.id).is("account_id", null);
  }
}

/** Foremen who added this phone before the partner registered are linked to his account. */
async function linkPartner(accountId: number, phone: string): Promise<void> {
  unwrap(
    await db
      .from("stakeholders")
      .update({ account_id: accountId })
      .eq("phone", phone)
      .is("account_id", null),
  );
}

async function accountPhone(accountId: number): Promise<string | null> {
  const row = maybe(await db.from("accounts").select("phone").eq("id", accountId).maybeSingle());
  return row?.phone ?? null;
}

/** Name and phone of each foreman account, for lists shown to workers and partners. */
async function foremanInfo(
  ids: (number | null)[],
): Promise<Map<number, { name: string | null; phone: string }>> {
  const unique = [...new Set(ids.filter((id): id is number => id !== null))];
  const out = new Map<number, { name: string | null; phone: string }>();
  if (unique.length === 0) return out;
  const rows = unwrap(await db.from("accounts").select("id, name, phone").in("id", unique));
  for (const r of rows) out.set(r.id, { name: r.name, phone: r.phone });
  return out;
}

/** The signed-in worker's own row in one shift, or null when he is not in it. */
async function myWorkerRow(session: SessionRow, shiftId: number) {
  if (session.role !== "worker" || !session.accountId) return null;
  return maybe(
    await db
      .from("workers")
      .select("*")
      .eq("account_id", session.accountId)
      .eq("shift_id", shiftId)
      .maybeSingle(),
  );
}

export async function handleAuth(request: Request): Promise<Response> {
  const raw = await readJson(request);
  if (raw === undefined) return json({ error: "طلب غير صالح" }, 400);
  const parsed = authBodySchema.safeParse(raw);
  if (!parsed.success) return json({ error: "بيانات ناقصة أو غلط" }, 400);
  try {
    return await authHandle(parsed.data, request);
  } catch (err) {
    return serverError("auth error", err);
  }
}

// --------------------------------------------------------------- /api/state

async function latestNotifications(
  role: string,
  workerId?: number,
  stakeholderId?: number,
  accountId?: number,
) {
  let query = db.from("notifications").select("id, title, body, created_at");
  if (role === "worker" && workerId) query = query.eq("worker_id", workerId);
  else if (role === "stakeholder" && stakeholderId) query = query.eq("stakeholder_id", stakeholderId);
  else if (role === "foreman" && accountId)
    query = query.eq("role", "foreman").eq("account_id", accountId);
  else return [];
  const rows = unwrap(await query.order("id", { ascending: false }).limit(30));
  return rows.map((n) => ({ id: n.id, title: n.title, body: n.body, createdAt: n.created_at }));
}

async function stakeholderPayouts(stakeholderId: number) {
  const payoutRows = unwrap(
    await db
      .from("payouts")
      .select("shift_id, outcome, amount, paid_at")
      .eq("stakeholder_id", stakeholderId)
      .order("id", { ascending: false })
      .limit(500),
  );
  const shiftIds = [...new Set(payoutRows.map((p) => p.shift_id))];
  const shiftRows = shiftIds.length
    ? unwrap(
        await db.from("shifts").select("id, code, status, created_at, ended_at").in("id", shiftIds),
      )
    : [];
  return payoutRows.flatMap((p) => {
    const s = shiftRows.find((row) => row.id === p.shift_id);
    if (!s) return [];
    return [
      {
        shiftId: p.shift_id,
        outcome: p.outcome,
        amount: p.amount,
        paidAt: p.paid_at,
        code: s.code,
        status: s.status,
        shiftStatus: s.status,
        shiftCreatedAt: s.created_at,
        shiftEndedAt: s.ended_at,
      },
    ];
  });
}

async function stateHandle(session: SessionRow, params: URLSearchParams): Promise<Response> {
  if (session.role === "foreman" && session.accountId) {
    const stakeholderRows = unwrap(
      await db
        .from("stakeholders")
        .select("id, type, label, phone, account_id")
        .eq("foreman_account_id", session.accountId)
        .order("id", { ascending: false })
        .limit(1000),
    );
    const meRow = maybe(
      await db.from("accounts").select("name, phone").eq("id", session.accountId).maybeSingle(),
    );
    const active = maybe(
      await db
        .from("shifts")
        .select("*")
        .eq("status", "active")
        .eq("foreman_account_id", session.accountId)
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle(),
    );
    let activeShift = null;
    if (active) {
      const workerRows = unwrap(await db.from("workers").select("*").eq("shift_id", active.id));
      const absenceRows = unwrap(
        await db.from("absences").select("worker_id, stage").eq("shift_id", active.id),
      );
      activeShift = {
        id: active.id,
        code: active.code,
        stage: active.stage,
        createdAt: active.created_at,
        workers: workerRows.map((w) => ({
          id: w.id,
          name: w.name,
          nickname: w.nickname,
          phone: w.phone,
          team: w.team,
        })),
        absences: absenceRows.map((a) => ({ workerId: a.worker_id, stage: a.stage })),
      };
    }
    return json({
      role: "foreman",
      me: { name: meRow?.name ?? null, phone: meRow?.phone ?? "" },
      activeShift,
      stakeholders: stakeholderRows.map((s) => ({
        id: s.id,
        type: s.type,
        label: s.label,
        phone: s.phone,
        registered: s.account_id !== null,
      })),
      notifications: await latestNotifications("foreman", undefined, undefined, session.accountId),
    });
  }

  if (session.role === "worker" && session.accountId) {
    const shiftParam = Number(params.get("shift"));
    if (!Number.isInteger(shiftParam) || shiftParam <= 0) {
      // «وردياتي»: every shift this account is in, and nobody else's.
      const phone = await accountPhone(session.accountId);
      if (phone) await linkListedWorkers(session.accountId, phone);
      const rows = unwrap(
        await db
          .from("workers")
          .select("id, shift_id, name, nickname, team")
          .eq("account_id", session.accountId)
          .order("id", { ascending: false })
          .limit(500),
      );
      const shiftIds = rows.map((r) => r.shift_id);
      const shiftRows = shiftIds.length
        ? unwrap(
            await db
              .from("shifts")
              .select("id, code, status, stage, outcome, amount, created_at, ended_at, foreman_account_id")
              .in("id", shiftIds),
          )
        : [];
      const foremen = await foremanInfo(shiftRows.map((s) => s.foreman_account_id));
      return json({
        role: "worker",
        view: "list",
        phone,
        shifts: rows.flatMap((r) => {
          const s = shiftRows.find((row) => row.id === r.shift_id);
          if (!s) return [];
          const foreman = s.foreman_account_id ? foremen.get(s.foreman_account_id) : undefined;
          return [
            {
              shiftId: s.id,
              code: s.code,
              status: s.status,
              stage: s.stage,
              outcome: s.outcome,
              amount: s.amount,
              createdAt: s.created_at,
              endedAt: s.ended_at,
              foremanName: foreman?.name ?? null,
              myName: r.name,
              myNickname: r.nickname,
              team: r.team,
            },
          ];
        }),
      });
    }

    const me = await myWorkerRow(session, shiftParam);
    if (!me) return json({ error: "إنت ما مسجل في الوردية دي" }, 404);
    const shift = maybe(await db.from("shifts").select("*").eq("id", me.shift_id).maybeSingle());
    if (!shift) return json({ error: "الوردية ما موجودة" }, 404);
    const all = unwrap(
      await db.from("workers").select("id, name, nickname, team").eq("shift_id", shift.id),
    );
    const myBurns = unwrap(
      await db.from("absences").select("stage").eq("worker_id", me.id).eq("shift_id", shift.id),
    );
    const foremen = await foremanInfo([shift.foreman_account_id]);
    return json({
      role: "worker",
      me: { id: me.id, name: me.name, nickname: me.nickname, phone: me.phone, team: me.team },
      foremanName: shift.foreman_account_id
        ? (foremen.get(shift.foreman_account_id)?.name ?? null)
        : null,
      shift: {
        id: shift.id,
        code: shift.code,
        status: shift.status,
        stage: shift.stage,
        outcome: shift.outcome,
        amount: shift.amount,
        createdAt: shift.created_at,
      },
      workers: all,
      myAbsences: myBurns.map((a) => a.stage),
      notifications: await latestNotifications("worker", me.id),
    });
  }

  if (session.role === "partner" && session.accountId) {
    const linkParam = Number(params.get("partner"));
    if (!Number.isInteger(linkParam) || linkParam <= 0) {
      // Every foreman linked to this partner's account, and nobody else's.
      const phone = await accountPhone(session.accountId);
      if (phone) await linkPartner(session.accountId, phone);
      const links = unwrap(
        await db
          .from("stakeholders")
          .select("id, type, label, foreman_account_id")
          .eq("account_id", session.accountId)
          .order("id", { ascending: false })
          .limit(1000),
      );
      const foremen = await foremanInfo(links.map((l) => l.foreman_account_id));
      return json({
        role: "partner",
        view: "list",
        phone,
        links: links.flatMap((l) => {
          const foreman = l.foreman_account_id ? foremen.get(l.foreman_account_id) : undefined;
          if (!foreman) return [];
          return [
            {
              id: l.id,
              type: l.type,
              label: l.label,
              foremanName: foreman.name,
              foremanPhone: foreman.phone,
            },
          ];
        }),
      });
    }

    const st = maybe(
      await db
        .from("stakeholders")
        .select("id, type, label, account_id, foreman_account_id")
        .eq("id", linkParam)
        .maybeSingle(),
    );
    if (!st || st.account_id !== session.accountId) {
      return json({ error: "رئيس الكلة ده ما مربوط بحسابك" }, 404);
    }
    const foremen = await foremanInfo([st.foreman_account_id]);
    const foreman = st.foreman_account_id ? foremen.get(st.foreman_account_id) : undefined;
    return json({
      role: "stakeholder",
      me: { id: st.id, type: st.type, label: st.label },
      foreman: foreman ? { name: foreman.name, phone: foreman.phone } : null,
      payouts: await stakeholderPayouts(st.id),
      notifications: await latestNotifications("stakeholder", undefined, st.id),
    });
  }

  if (session.role === "stakeholder" && session.stakeholderId) {
    const st = maybe(
      await db
        .from("stakeholders")
        .select("id, type, label")
        .eq("id", session.stakeholderId)
        .maybeSingle(),
    );
    if (!st) return unauthorized();
    return json({
      role: "stakeholder",
      me: st,
      payouts: await stakeholderPayouts(st.id),
      notifications: await latestNotifications("stakeholder", undefined, st.id),
    });
  }

  return unauthorized();
}

export async function handleState(request: Request): Promise<Response> {
  try {
    const session = await getSession(request);
    if (!session) return unauthorized();
    return await stateHandle(session, new URL(request.url).searchParams);
  } catch (err) {
    return serverError("state error", err);
  }
}

// ------------------------------------------------------------- /api/foreman

const teamIds = WORKER_TEAMS.map((t) => t.id) as [string, ...string[]];

const workerInput = z.object({
  name: z.string().trim().min(1).max(60),
  nickname: z.string().trim().max(60).nullable().optional(),
  phone: z.string().trim().max(20).nullable().optional(),
  team: z.enum(teamIds),
});

const foremanBodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create-shift"), workers: z.array(workerInput).min(1).max(120) }),
  z.object({
    action: z.literal("absence"),
    shiftId: z.number().int().positive(),
    workerId: z.number().int().positive(),
    stage: z.string(),
  }),
  z.object({ action: z.literal("complete-stage"), shiftId: z.number().int().positive() }),
  z.object({
    action: z.literal("end-shift"),
    shiftId: z.number().int().positive(),
    outcome: z.enum(["nothing", "amount"]),
    amount: z.number().positive().max(1e12).optional(),
  }),
  z.object({
    action: z.literal("set-payout"),
    shiftId: z.number().int().positive(),
    stakeholderId: z.number().int().positive(),
    outcome: z.enum(["nothing", "amount"]),
    amount: z.number().positive().max(1e12).optional(),
  }),
  z.object({
    action: z.literal("add-stakeholder"),
    type: z.enum(["investor", "line", "lorry"]),
    label: z.string().trim().max(60).optional(),
  }),
  addPartnerSchema,
  z.object({ action: z.literal("set-name"), name: personName }),
]);

async function uniqueShiftCode(): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const code = randomDigits(6);
    const existing = maybe(await db.from("shifts").select("id").eq("code", code).maybeSingle());
    if (!existing) return code;
  }
  throw new Error("no unique code");
}

async function uniqueStakeholderCode(): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const code = randomDigits(STAKEHOLDER_CODE_LENGTH);
    const existing = maybe(
      await db.from("stakeholders").select("id").eq("code_hash", hashCode(code)).maybeSingle(),
    );
    if (!existing) return code;
  }
  throw new Error("no unique code");
}

/** A foreman acts only on their own shifts. */
export function isMine(shift: { foreman_account_id: number | null }, session: SessionRow): boolean {
  return session.role !== "foreman" || shift.foreman_account_id === session.accountId;
}

/** The foreman who owns a shift, for notifications addressed to him. */
function ownerOf(shift: { foreman_account_id: number | null }): { accountId?: number } {
  return shift.foreman_account_id ? { accountId: shift.foreman_account_id } : {};
}

async function loadShift(id: number) {
  return maybe(await db.from("shifts").select("*").eq("id", id).maybeSingle());
}

async function foremanHandle(
  body: z.infer<typeof foremanBodySchema>,
  session: SessionRow,
): Promise<Response> {
  if (body.action === "create-shift") {
    const code = await uniqueShiftCode();
    const shift = unwrap(
      await db
        .from("shifts")
        .insert({ code, foreman_account_id: session.accountId })
        .select("id, code")
        .single(),
    );
    unwrap(
      await db.from("workers").insert(
        body.workers.map((w) => ({
          shift_id: shift.id,
          name: w.name,
          nickname: w.nickname || null,
          phone: w.phone ? normalizePhone(w.phone) : null,
          team: w.team,
        })),
      ),
    );
    return json({ shiftId: shift.id, code: shift.code });
  }

  if (body.action === "absence") {
    const stageIds = STAGES.map((s) => s.id) as string[];
    if (!stageIds.includes(body.stage)) return json({ error: "مرحلة غير معروفة" }, 400);
    const shift = await loadShift(body.shiftId);
    if (!shift || shift.status !== "active" || !isMine(shift, session)) {
      return json({ error: "الوردية ما نشطة" }, 400);
    }
    const worker = maybe(
      await db.from("workers").select("id, shift_id").eq("id", body.workerId).maybeSingle(),
    );
    if (!worker || worker.shift_id !== shift.id) {
      return json({ error: "العامل ما موجود بهذي الوردية" }, 400);
    }
    const existing = maybe(
      await db
        .from("absences")
        .select("id")
        .eq("worker_id", worker.id)
        .eq("stage", body.stage)
        .maybeSingle(),
    );
    if (existing) {
      unwrap(await db.from("absences").delete().eq("id", existing.id));
      return json({ marked: false });
    }
    unwrap(
      await db
        .from("absences")
        .insert({ shift_id: shift.id, worker_id: worker.id, stage: body.stage }),
    );
    return json({ marked: true });
  }

  if (body.action === "complete-stage") {
    const shift = await loadShift(body.shiftId);
    if (!shift || shift.status !== "active" || !isMine(shift, session)) {
      return json({ error: "الوردية ما نشطة" }, 400);
    }
    if (session.role === "worker") {
      const me = await myWorkerRow(session, shift.id);
      const allowed =
        me && (shift.stage === "taabah" || shift.stage === "raf" || me.team === shift.stage);
      if (!allowed) return unauthorized();
    }
    const next = nextStage(shift.stage);
    if (!next) return json({ error: "خلصت كل المراحل" }, 400);
    unwrap(await db.from("shifts").update({ stage: next }).eq("id", shift.id));
    const currentLabel = STAGE_LABELS[shift.stage] ?? shift.stage;
    const nextLabel = STAGE_LABELS[next] ?? next;
    const allWorkers = unwrap(await db.from("workers").select("id, team").eq("shift_id", shift.id));
    const recipients =
      next === "taabah" || next === "raf" ? allWorkers : allWorkers.filter((w) => w.team === next);
    const targets: NotifyTarget[] = recipients.map((w) => ({
      role: "worker" as const,
      workerId: w.id,
      shiftId: shift.id,
      title: `خلصت ${currentLabel}`,
      body: `يلا على ${nextLabel}`,
    }));
    targets.push({
      role: "foreman",
      ...ownerOf(shift),
      shiftId: shift.id,
      title: `خلصت ${currentLabel}`,
      body: `الوردية ${shift.code}، يلا على ${nextLabel}`,
    });
    await notify(targets);
    return json({ ok: true, stage: next });
  }

  if (body.action === "end-shift") {
    const shift = await loadShift(body.shiftId);
    if (!shift || shift.status !== "active" || !isMine(shift, session)) {
      return json({ error: "الوردية ما نشطة" }, 400);
    }
    const outcome = body.outcome;
    const amount = outcome === "amount" ? (body.amount ?? 0) : null;
    unwrap(
      await db
        .from("shifts")
        .update({ status: "ended", outcome, amount, ended_at: new Date().toISOString() })
        .eq("id", shift.id),
    );
    const allWorkers = unwrap(await db.from("workers").select("id").eq("shift_id", shift.id));
    const allStakeholders = shift.foreman_account_id
      ? unwrap(
          await db
            .from("stakeholders")
            .select("id")
            .eq("foreman_account_id", shift.foreman_account_id),
        )
      : [];
    const workerTargets: NotifyTarget[] = allWorkers.map((w) => ({
      role: "worker" as const,
      workerId: w.id,
      shiftId: shift.id,
      title: "انتهت الوردية",
      body:
        outcome === "nothing"
          ? `الوردية ${shift.code} ظوطت، ما جابت حاجة`
          : `نصيبك من الوردية ${shift.code}: ${amount} قروش`,
    }));
    const stakeholderTargets: NotifyTarget[] =
      outcome === "nothing"
        ? allStakeholders.map((s) => ({
            role: "stakeholder" as const,
            stakeholderId: s.id,
            shiftId: shift.id,
            title: "انتهت الوردية",
            body: `الوردية ${shift.code} ظوطت، ما جابت حاجة`,
          }))
        : [];
    await notify([
      ...workerTargets,
      ...stakeholderTargets,
      {
        role: "foreman",
        ...ownerOf(shift),
        shiftId: shift.id,
        title: "انتهت الوردية",
        body:
          outcome === "nothing"
            ? `الوردية ${shift.code} ظوطت`
            : `انتهت الوردية ${shift.code}، الفرد ${amount} قروش`,
      },
    ]);
    return json({ ok: true });
  }

  if (body.action === "set-payout") {
    const shift = await loadShift(body.shiftId);
    if (!shift || !isMine(shift, session)) return json({ error: "الوردية ما موجودة" }, 400);
    const st = maybe(
      await db
        .from("stakeholders")
        .select("id, type, label, foreman_account_id")
        .eq("id", body.stakeholderId)
        .maybeSingle(),
    );
    if (!st || st.foreman_account_id !== session.accountId) {
      return json({ error: "الحساب ما موجود" }, 400);
    }
    const outcome = body.outcome;
    const amount = outcome === "amount" ? (body.amount ?? 0) : null;
    unwrap(
      await db.from("payouts").upsert(
        {
          shift_id: shift.id,
          stakeholder_id: st.id,
          outcome,
          amount,
          paid_at: new Date().toISOString(),
        },
        { onConflict: "shift_id,stakeholder_id" },
      ),
    );
    const stLabel = st.label ? ` (${st.label})` : "";
    await notify([
      {
        role: "stakeholder",
        stakeholderId: st.id,
        shiftId: shift.id,
        title: "حسابك من الوردية",
        body:
          outcome === "nothing"
            ? `الوردية ${shift.code} ظوطت، ما جابت حاجة`
            : `نصيبك من الوردية ${shift.code}: ${amount} قروش`,
      },
      {
        role: "foreman",
        ...ownerOf(shift),
        shiftId: shift.id,
        title: "تم تحديث الحساب",
        body: `${STAKEHOLDER_LABELS[st.type] ?? st.type}${stLabel}، الوردية ${shift.code}`,
      },
    ]);
    return json({ ok: true });
  }

  if (body.action === "set-name") {
    if (!session.accountId) return unauthorized();
    unwrap(await db.from("accounts").update({ name: body.name }).eq("id", session.accountId));
    return json({ ok: true });
  }

  if (body.action === "add-partner") {
    // By phone, before or after the partner registers: the link shows in his account by itself.
    if (!session.accountId) return unauthorized();
    const phone = normalizePhone(body.phone);
    const dup = "الرقم ده مضاف عندك من قبل";
    const existing = maybe(
      await db
        .from("stakeholders")
        .select("id")
        .eq("foreman_account_id", session.accountId)
        .eq("phone", phone)
        .maybeSingle(),
    );
    if (existing) return json({ error: dup }, 409);
    const account = maybe(
      await db.from("accounts").select("id, role").eq("phone", phone).maybeSingle(),
    );
    if (account && account.role !== "partner") {
      return json({ error: "الرقم ده مسجل كعامل أو رئيس كلة — اطلب منه رقم تاني" }, 409);
    }
    const inserted = await db
      .from("stakeholders")
      .insert({
        type: body.type,
        label: body.name,
        phone,
        account_id: account ? account.id : null,
        // No generated code for a phone-based partner: a value no code can ever hash to.
        code_hash: `phone:${crypto.randomUUID()}`,
        foreman_account_id: session.accountId,
      })
      .select("id, type, label")
      .single();
    if (inserted.error?.code === "23505") return json({ error: dup }, 409);
    const st = unwrap(inserted);
    const foremen = await foremanInfo([session.accountId]);
    const me = foremen.get(session.accountId);
    await notify([
      {
        role: "stakeholder",
        stakeholderId: st.id,
        title: "رئيس كلة ضافك",
        body: `${me?.name ?? me?.phone ?? "رئيس كلة"} ضافك كـ${STAKEHOLDER_LABELS[st.type] ?? st.type}`,
      },
    ]);
    return json({ id: st.id, type: st.type, label: st.label, registered: account !== null });
  }

  // add-stakeholder: the code is shown once to the foreman and only its keyed hash is stored.
  const code = await uniqueStakeholderCode();
  const st = unwrap(
    await db
      .from("stakeholders")
      .insert({
        type: body.type,
        label: body.label || null,
        code_hash: hashCode(code),
        foreman_account_id: session.accountId,
      })
      .select("id, type, label")
      .single(),
  );
  return json({ id: st.id, code, type: st.type, label: st.label });
}

export async function handleForeman(request: Request): Promise<Response> {
  const raw = await readJson(request);
  if (raw === undefined) return json({ error: "طلب غير صالح" }, 400);
  const parsed = foremanBodySchema.safeParse(raw);
  if (!parsed.success) return json({ error: "بيانات ناقصة أو غلط" }, 400);
  try {
    const session = await getSession(request);
    if (!session) return unauthorized();
    if (session.role !== "foreman") {
      const allowed = session.role === "worker" && parsed.data.action === "complete-stage";
      if (!allowed) return unauthorized();
    }
    return await foremanHandle(parsed.data, session);
  } catch (err) {
    return serverError("foreman error", err);
  }
}

// -------------------------------------------------------------- /api/worker

async function joinShift(
  body: Extract<z.infer<typeof workerBodySchema>, { action: "join-shift" }>,
  accountId: number,
  address: string,
): Promise<Response> {
  // Guessing shift codes is limited per account.
  const keys = await takePersonAttempt(`join:${accountId}`, address);
  if (!keys) return tooManyAttempts();
  const shift = maybe(await db.from("shifts").select("*").eq("code", body.code).maybeSingle());
  if (!shift) return json({ error: "ما فيه وردية بهذا الكود" }, 404);
  await releaseAttempts(keys);

  const already = json({ error: ALREADY_IN_SHIFT }, 409);
  const list = unwrap(await db.from("workers").select("*").eq("shift_id", shift.id));
  if (list.some((w) => w.account_id === accountId)) return already;

  const phone = await accountPhone(accountId);
  if (!phone) return unauthorized();
  // The foreman listed this phone: the worker takes that listed place.
  let worker = list.find((w) => !w.account_id && w.phone && normalizePhone(w.phone) === phone);
  if (worker) {
    const claimed = await db
      .from("workers")
      .update({ account_id: accountId, device_id: body.deviceId ?? worker.device_id })
      .eq("id", worker.id)
      .is("account_id", null);
    if (claimed.error?.code === "23505") return already;
    unwrap(claimed);
  } else {
    if (!body.name || !body.team) {
      return json({ needsProfile: true, shift: { id: shift.id, code: shift.code } });
    }
    if (shift.status !== "active") {
      return json({ error: "الوردية دي انتهت — ما تقدر تنضاف ليها" }, 400);
    }
    if (list.length >= 200) {
      return json({ error: "الوردية مليانة — كلم رئيس الكلة" }, 400);
    }
    const inserted = await db
      .from("workers")
      .insert({
        shift_id: shift.id,
        name: body.name,
        nickname: body.nickname || null,
        team: body.team,
        phone,
        account_id: accountId,
        device_id: body.deviceId ?? null,
      })
      .select("*")
      .single();
    // The database allows one place per account in a shift, even for two taps at once.
    if (inserted.error?.code === "23505") return already;
    worker = unwrap(inserted);
  }

  if (shift.status === "active") {
    try {
      await notify([
        {
          role: "foreman",
          ...ownerOf(shift),
          shiftId: shift.id,
          title: JOIN_NOTICE_TITLE,
          body: joinNoticeBody(worker),
        },
      ]);
    } catch (err) {
      // The worker is in; a failed notice must not block joining.
      console.error("join notice failed", err instanceof Error ? err.message : err);
    }
  }
  return json({ joined: true, shiftId: shift.id });
}

export async function handleWorker(request: Request): Promise<Response> {
  const raw = await readJson(request);
  if (raw === undefined) return json({ error: "طلب غير صالح" }, 400);
  const parsed = workerBodySchema.safeParse(raw);
  if (!parsed.success) return json({ error: "بيانات ناقصة أو غلط" }, 400);
  try {
    const session = await getSession(request);
    if (!session || session.role !== "worker" || !session.accountId) return unauthorized();
    const body = parsed.data;
    if (body.action === "join-shift") {
      return await joinShift(body, session.accountId, clientAddress(request));
    }

    const shiftId = body.shiftId;
    const me = await myWorkerRow(session, shiftId);
    if (!me) return unauthorized();
    const others = unwrap(await db.from("workers").select("id").eq("shift_id", shiftId));
    const targets = others
      .filter((w) => w.id !== me.id)
      .map((w) => ({
        role: "worker" as const,
        workerId: w.id,
        shiftId,
        title: "قرنت!",
        body: `${me.name}${me.nickname ? ` (${me.nickname})` : ""} قرنت — خلاص الوقت`,
      }));
    await notify(targets);
    return json({ ok: true, sent: targets.length });
  } catch (err) {
    return serverError("worker error", err);
  }
}

// ---------------------------------------------------------------- /api/push

const subSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(200) }),
});

export async function handlePushKey(): Promise<Response> {
  try {
    const keys = await getVapidKeys();
    return json({ publicKey: keys.publicKey });
  } catch (err) {
    return serverError("push key error", err);
  }
}

export async function handlePushSubscribe(request: Request): Promise<Response> {
  const raw = await readJson(request);
  if (raw === undefined) return json({ error: "طلب غير صالح" }, 400);
  const parsed = subSchema.safeParse(raw);
  if (!parsed.success) return json({ error: "اشتراك غير صالح" }, 400);
  try {
    const session = await getSession(request);
    if (!session) return unauthorized();
    unwrap(
      await db.from("push_subs").upsert(
        {
          endpoint: parsed.data.endpoint,
          p256dh: parsed.data.keys.p256dh,
          auth: parsed.data.keys.auth,
          role: session.role,
          account_id: session.accountId,
          // Workers and partners are reached through their account, across all their shifts.
          worker_id: null,
          stakeholder_id: session.stakeholderId,
          shift_id: null,
        },
        { onConflict: "endpoint" },
      ),
    );
    return json({ ok: true });
  } catch (err) {
    return serverError("push subscribe error", err);
  }
}

// ------------------------------------------------------------- /api/archive

export async function handleArchive(request: Request): Promise<Response> {
  try {
    const session = await getSession(request);
    if (!session) return unauthorized();

    if (session.role === "foreman" && session.accountId) {
      // Only this foreman's own shifts.
      const shiftRows = unwrap(
        await db
          .from("shifts")
          .select("*")
          .eq("foreman_account_id", session.accountId)
          .order("id", { ascending: false })
          .limit(200),
      );
      const ids = shiftRows.map((s) => s.id);
      const workerRows = ids.length
        ? unwrap(await db.from("workers").select("shift_id").in("shift_id", ids).limit(30000))
        : [];
      const absenceRows = ids.length
        ? unwrap(await db.from("absences").select("shift_id").in("shift_id", ids).limit(30000))
        : [];
      const payoutRows = ids.length
        ? unwrap(
            await db
              .from("payouts")
              .select("shift_id, stakeholder_id, outcome, amount")
              .in("shift_id", ids)
              .limit(30000),
          )
        : [];
      const stRows = unwrap(
        await db
          .from("stakeholders")
          .select("id, type, label")
          .eq("foreman_account_id", session.accountId),
      );
      return json({
        role: "foreman",
        shifts: shiftRows.map((s) => ({
          id: s.id,
          code: s.code,
          status: s.status,
          stage: s.stage,
          outcome: s.outcome,
          amount: s.amount,
          createdAt: s.created_at,
          endedAt: s.ended_at,
          workerCount: workerRows.filter((w) => w.shift_id === s.id).length,
          burnCount: absenceRows.filter((a) => a.shift_id === s.id).length,
          payouts: payoutRows
            .filter((p) => p.shift_id === s.id)
            .flatMap((p) => {
              const st = stRows.find((row) => row.id === p.stakeholder_id);
              if (!st) return [];
              return [
                {
                  stakeholderId: p.stakeholder_id,
                  type: st.type,
                  label: st.label,
                  outcome: p.outcome,
                  amount: p.amount,
                },
              ];
            }),
        })),
      });
    }

    if (session.role === "worker" && session.accountId) {
      // Only the shifts this account is in.
      const mine = unwrap(
        await db.from("workers").select("*").eq("account_id", session.accountId).limit(500),
      );
      const shiftIds = [...new Set(mine.map((w) => w.shift_id))];
      const mineIds = mine.map((w) => w.id);
      const shiftRows = shiftIds.length
        ? unwrap(
            await db.from("shifts").select("*").in("id", shiftIds).order("id", { ascending: false }),
          )
        : [];
      const myAbsences = mineIds.length
        ? unwrap(await db.from("absences").select("worker_id").in("worker_id", mineIds))
        : [];
      return json({
        role: "worker",
        shifts: shiftRows.map((s) => {
          const myRow = mine.find((w) => w.shift_id === s.id);
          return {
            id: s.id,
            code: s.code,
            status: s.status,
            outcome: s.outcome,
            amount: s.amount,
            createdAt: s.created_at,
            endedAt: s.ended_at,
            myName: myRow ? myRow.name : "",
            myTeam: myRow ? myRow.team : "",
            myBurns: myRow ? myAbsences.filter((a) => a.worker_id === myRow.id).length : 0,
          };
        }),
      });
    }

    if (session.role === "stakeholder" && session.stakeholderId) {
      return json({ role: "stakeholder", payouts: await stakeholderPayouts(session.stakeholderId) });
    }

    return unauthorized();
  } catch (err) {
    return serverError("archive error", err);
  }
}
