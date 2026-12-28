import { describe, expect, it } from "vitest";

import { authBodySchema, FOREMAN_MIN_PASSWORD, WORKER_MIN_PASSWORD } from "@/lib/credentials";
import { parseWorkerLine } from "@/lib/shared";

describe("sign-in rules", () => {
  it("refuses a new foreman password shorter than 12 characters", () => {
    expect(FOREMAN_MIN_PASSWORD).toBe(12);
    const base = { action: "foreman-register", phone: "0912345678", signupCode: "x" };
    expect(authBodySchema.safeParse({ ...base, pin: "12345678901" }).success).toBe(false);
    expect(authBodySchema.safeParse({ ...base, pin: "123456789012" }).success).toBe(true);
  });

  it("refuses a new foreman without the owner's sign-up code", () => {
    const res = authBodySchema.safeParse({
      action: "foreman-register",
      phone: "0912345678",
      pin: "123456789012",
    });
    expect(res.success).toBe(false);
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
