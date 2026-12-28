import { describe, expect, it } from "vitest";

import { authBodySchema, FOREMAN_MIN_PASSWORD, WORKER_MIN_PASSWORD } from "@/lib/credentials";
import {
  JOIN_NOTICE_TITLE,
  TEAM_LABELS,
  WORKER_TEAMS,
  joinNoticeBody,
  parseWorkerLine,
  workerMatches,
} from "@/lib/shared";

describe("sign-in rules", () => {
  it("refuses a new foreman password shorter than 12 characters", () => {
    expect(FOREMAN_MIN_PASSWORD).toBe(12);
    const base = { action: "foreman-register", phone: "0912345678" };
    expect(authBodySchema.safeParse({ ...base, pin: "12345678901" }).success).toBe(false);
    expect(authBodySchema.safeParse({ ...base, pin: "123456789012" }).success).toBe(true);
  });

  it("lets any foreman sign up with only a phone and password, no sign-up code", () => {
    const res = authBodySchema.safeParse({
      action: "foreman-register",
      phone: "0912345678",
      pin: "123456789012",
    });
    expect(res.success).toBe(true);
  });

  it("lets a worker whose phone is not listed add themselves with a name and team", () => {
    const base = { action: "worker-join", code: "123456", phone: "0977777777", pin: "12345678" };
    expect(authBodySchema.safeParse({ ...base, name: "سالم", team: "tabbakh" }).success).toBe(true);
    expect(authBodySchema.safeParse({ ...base, name: "سالم", team: "boss" }).success).toBe(false);
  });

  it("requires a phone and password to join a shift as a worker", () => {
    expect(WORKER_MIN_PASSWORD).toBe(8);
    expect(authBodySchema.safeParse({ action: "worker-join", code: "123456" }).success).toBe(false);
    expect(
      authBodySchema.safeParse({
        action: "worker-join",
        code: "123456",
        phone: "0912345678",
        pin: "12345678",
      }).success,
    ).toBe(true);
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

  it("lets a worker add themselves to the تفجير category", () => {
    const res = authBodySchema.safeParse({
      action: "worker-join",
      code: "123456",
      phone: "0977777777",
      pin: "12345678",
      name: "عثمان",
      team: "tafjeer",
    });
    expect(res.success).toBe(true);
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
