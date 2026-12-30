import { describe, expect, it } from "vitest";

import {
  addPartnerSchema,
  authBodySchema,
  FOREMAN_MIN_PASSWORD,
  WORKER_MIN_PASSWORD,
  workerBodySchema,
} from "@/lib/credentials";
import {
  ALREADY_IN_SHIFT,
  JOIN_NOTICE_TITLE,
  STAKEHOLDER_LABELS,
  TEAM_LABELS,
  foremanMatches,
  WORKER_TEAMS,
  joinNoticeBody,
  parseWorkerLine,
  workerMatches,
} from "@/lib/shared";

describe("sign-in rules", () => {
  it("refuses a new foreman password shorter than 12 characters", () => {
    expect(FOREMAN_MIN_PASSWORD).toBe(12);
    const base = { action: "foreman-register", phone: "0912345678", name: "الطيب" };
    expect(authBodySchema.safeParse({ ...base, pin: "12345678901" }).success).toBe(false);
    expect(authBodySchema.safeParse({ ...base, pin: "123456789012" }).success).toBe(true);
  });

  it("lets any foreman sign up with only a phone and password, no sign-up code", () => {
    const res = authBodySchema.safeParse({
      action: "foreman-register",
      phone: "0912345678",
      name: "الطيب",
      pin: "123456789012",
    });
    expect(res.success).toBe(true);
  });

  it("signs a worker in with only a phone and password, no shift code", () => {
    expect(WORKER_MIN_PASSWORD).toBe(8);
    const ok = { action: "worker-login", phone: "0912345678", pin: "12345678" };
    expect(authBodySchema.safeParse(ok).success).toBe(true);
    expect(authBodySchema.safeParse({ action: "worker-login", phone: "0912345678" }).success).toBe(false);
  });

  it("signs a partner in with a phone and password", () => {
    const ok = { action: "partner-login", phone: "0912345678", pin: "12345678" };
    expect(authBodySchema.safeParse(ok).success).toBe(true);
  });
});

describe("joining a shift", () => {
  const base = { action: "join-shift", code: "123456" };

  it("takes a name and a category for that shift only", () => {
    expect(workerBodySchema.safeParse({ ...base, name: "سالم", team: "tafjeer" }).success).toBe(true);
    expect(workerBodySchema.safeParse({ ...base, name: "سالم", team: "qatr" }).success).toBe(true);
    expect(workerBodySchema.safeParse({ ...base, name: "سالم", team: "boss" }).success).toBe(false);
  });

  it("tells a worker who is already in the shift, in Arabic", () => {
    expect(ALREADY_IN_SHIFT).toContain("مسجل في الوردية دي من قبل");
  });
});

describe("partners", () => {
  it("has the three partner types with their names", () => {
    expect(STAKEHOLDER_LABELS).toEqual({
      investor: "مستثمر",
      lorry: "صاحب اللوري",
      line: "صاحب الخط",
    });
  });

  it("lets a foreman add a partner by phone, name and type", () => {
    const base = { action: "add-partner", phone: "0955555555", name: "حسن" };
    expect(addPartnerSchema.safeParse({ ...base, type: "lorry" }).success).toBe(true);
    expect(addPartnerSchema.safeParse({ ...base, type: "worker" }).success).toBe(false);
    expect(addPartnerSchema.safeParse({ action: "add-partner", name: "حسن", type: "line" }).success).toBe(false);
  });

  it("finds a foreman by part of his name", () => {
    const foreman = { foremanName: "عبد الله الطيب", foremanPhone: "0911111111" };
    expect(foremanMatches(foreman, "الطيب")).toBe(true);
    expect(foremanMatches(foreman, "حامد")).toBe(false);
  });
});

describe("worker list parsing", () => {
  it("reads name, nickname, team and phone from one pasted line", () => {
    expect(parseWorkerLine("أحمد - أبو شارة - قطر - 0912345678")).toEqual({
      name: "أحمد",
      nickname: "أبو شارة",
      phone: "0912345678",
      team: "qatr",
    });
  });

  it("rejects a line with no team", () => {
    expect(parseWorkerLine("أحمد")).toHaveProperty("error");
  });
});

describe("worker categories", () => {
  it("has تفجير alongside the four existing categories", () => {
    expect(WORKER_TEAMS.map((t) => t.label)).toEqual(["دوام", "قطر", "ردخ", "طباخ", "تفجير"]);
    expect(TEAM_LABELS["tafjeer"]).toBe("تفجير");
  });

  it("still reads the old name ديناميت as تفجير", () => {
    expect(parseWorkerLine("عثمان - ديناميت")).toMatchObject({ team: "tafjeer" });
  });

  it("reads تفجير from a pasted worker line", () => {
    expect(parseWorkerLine("عثمان - تفجير - 0911111111")).toMatchObject({
      name: "عثمان",
      team: "tafjeer",
    });
  });
});

describe("workers list search", () => {
  const worker = { name: "أحمد", nickname: "أبو شارة", phone: "0912345678" };

  it("finds a worker by part of the name or nickname", () => {
    expect(workerMatches(worker, "أحم")).toBe(true);
    expect(workerMatches(worker, "شارة")).toBe(true);
    expect(workerMatches(worker, "سالم")).toBe(false);
  });

  it("finds a worker by part of the phone number, with or without the country code", () => {
    expect(workerMatches(worker, "2345")).toBe(true);
    expect(workerMatches(worker, "+249912345678")).toBe(true);
    expect(workerMatches(worker, "0999")).toBe(false);
  });

  it("shows everyone when the search is empty", () => {
    expect(workerMatches(worker, "  ")).toBe(true);
  });
});

describe("join notice", () => {
  it("names the worker and the category", () => {
    expect(JOIN_NOTICE_TITLE).toBe("عامل جديد دخل الوردية");
    expect(joinNoticeBody({ name: "عثمان", nickname: null, team: "tafjeer" })).toBe("عثمان — تفجير");
  });
});
