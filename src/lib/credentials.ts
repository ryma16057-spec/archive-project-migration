// Sign-in rules shared by the screens and the server.
import { z } from "zod";

import { WORKER_TEAMS } from "./shared";

export const FOREMAN_MIN_PASSWORD = 12;
export const WORKER_MIN_PASSWORD = 8;

const teamIds = WORKER_TEAMS.map((t) => t.id) as [string, ...string[]];
const phone = z.string().trim().min(9).max(15);
const password = z.string().min(1).max(100);
export const personName = z.string().trim().min(2).max(60);

export const authBodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("status") }),
  z.object({ action: z.literal("logout") }),
  z.object({ action: z.literal("foreman-login"), phone, pin: password }),
  z.object({
    action: z.literal("foreman-register"),
    phone,
    name: personName,
    pin: z.string().min(FOREMAN_MIN_PASSWORD).max(100),
  }),
  z.object({
    action: z.literal("stakeholder-login"),
    code: z.string().trim().min(4).max(20),
  }),
  // One account per phone: the first password typed becomes the person's own.
  z.object({ action: z.literal("worker-login"), phone, pin: password }),
  z.object({ action: z.literal("partner-login"), phone, pin: password }),
]);

export type AuthBody = z.infer<typeof authBodySchema>;

const teamField = z.enum(teamIds);

export const workerBodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("qrnt"), shiftId: z.number().int().positive() }),
  z.object({
    action: z.literal("join-shift"),
    code: z.string().trim().min(3).max(12),
    // The worker's name and category for this shift only.
    name: z.string().trim().min(1).max(60).optional(),
    nickname: z.string().trim().max(60).optional(),
    team: teamField.optional(),
    deviceId: z.string().trim().min(8).max(64).optional(),
  }),
]);

export const addPartnerSchema = z.object({
  action: z.literal("add-partner"),
  phone,
  name: personName,
  type: z.enum(["investor", "lorry", "line"]),
});
