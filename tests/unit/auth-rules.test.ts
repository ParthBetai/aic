import { describe, expect, it } from "vitest";
import {
  isOtpUsable,
  isSameOriginRequest,
  isSessionActive,
  safeReturnPath,
  viaSignIn,
  roleRequiresMfa,
  summarizeUserAgent,
} from "@/features/auth/rules";
import { inviteAcceptSchema, otpVerifySchema } from "@/features/auth/schemas";

describe("auth business rules", () => {
  it("requires second step only for admins and portfolio managers", () => {
    expect(roleRequiresMfa("admin")).toBe(true);
    expect(roleRequiresMfa("portfolio_manager")).toBe(true);
    expect(roleRequiresMfa("mentor")).toBe(false);
    expect(roleRequiresMfa("founder")).toBe(false);
  });

  it("enforces OTP attempts, expiry, and single use", () => {
    const future = new Date(Date.now() + 60_000);
    const past = new Date(Date.now() - 1_000);

    expect(isOtpUsable({ attempts: 0, consumedAt: null, expiresAt: future })).toBe(true);
    expect(isOtpUsable({ attempts: 5, consumedAt: null, expiresAt: future })).toBe(false);
    expect(isOtpUsable({ attempts: 0, consumedAt: new Date(), expiresAt: future })).toBe(false);
    expect(isOtpUsable({ attempts: 0, consumedAt: null, expiresAt: past })).toBe(false);
  });

  it("checks active sessions and profile status", () => {
    const future = new Date(Date.now() + 60_000);
    const past = new Date(Date.now() - 1_000);

    expect(isSessionActive({ revokedAt: null, expiresAt: future, profileStatus: "active" })).toBe(true);
    expect(isSessionActive({ revokedAt: new Date(), expiresAt: future, profileStatus: "active" })).toBe(false);
    expect(isSessionActive({ revokedAt: null, expiresAt: past, profileStatus: "active" })).toBe(false);
    expect(isSessionActive({ revokedAt: null, expiresAt: future, profileStatus: "closed" })).toBe(false);
  });

  it("checks same-origin CSRF protection", () => {
    expect(isSameOriginRequest("http://127.0.0.1:3000", "http://127.0.0.1:3000")).toBe(true);
    expect(isSameOriginRequest("https://evil.example", "http://127.0.0.1:3000")).toBe(false);
    expect(isSameOriginRequest("not-a-url", "http://127.0.0.1:3000")).toBe(false);
    expect(isSameOriginRequest(null, "http://127.0.0.1:3000")).toBe(false);
  });

  it("comes back only to a page of this app", () => {
    expect(viaSignIn("/sign-in", "/reports/list?month=2026-12&count=held")).toBe("/sign-in?next=%2Freports%2Flist%3Fmonth%3D2026-12%26count%3Dheld");
    expect(viaSignIn("/mfa", "/")).toBe("/mfa");
    expect(viaSignIn("/sign-in", null)).toBe("/sign-in");
    for (const elsewhere of ["//evil.example", "https://evil.example", "/\\evil.example", "evil", "", undefined]) {
      expect(safeReturnPath(elsewhere), String(elsewhere)).toBe("/");
    }
  });

  it("rejects signup without 18+ confirmation and allows empty optional consents", () => {
    const base = {
      token: "a".repeat(32),
      fullName: "Test Founder",
      language: "en" as const,
      consentPhoneReminders: false,
      consentSpeechToText: false,
    };

    expect(inviteAcceptSchema.safeParse({ ...base, adultConfirmed: false }).success).toBe(false);
    expect(inviteAcceptSchema.safeParse({ ...base, adultConfirmed: true }).success).toBe(true);
    expect(otpVerifySchema.safeParse({ email: "a@example.in", code: "123456" }).success).toBe(true);
    expect(otpVerifySchema.safeParse({ email: "a@example.in", code: "12ab56" }).success).toBe(false);
    expect(summarizeUserAgent("Mozilla/5.0 Chrome/130.0 Android 14")).toBe("Chrome, Android");
  });
});
