import { APP_CONFIG } from "@/config/app";
import type { UserRole } from "@/features/auth/types";

export function roleRequiresMfa(role: UserRole): boolean {
  return role === "admin" || role === "portfolio_manager";
}

export function isSessionActive(params: {
  revokedAt: Date | null;
  expiresAt: Date;
  profileStatus: string;
  now?: Date;
}): boolean {
  const now = params.now ?? new Date();
  if (params.revokedAt !== null) return false;
  if (params.profileStatus !== "active") return false;
  return params.expiresAt.getTime() > now.getTime();
}

export function computeNextIdleExpiry(now = new Date()): Date {
  return new Date(now.getTime() + APP_CONFIG.sessionIdleHours * 60 * 60 * 1000);
}

export function computeOtpExpiry(now = new Date()): Date {
  return new Date(now.getTime() + APP_CONFIG.otpExpiryMinutes * 60 * 1000);
}

export function isOtpUsable(params: {
  attempts: number;
  consumedAt: Date | null;
  expiresAt: Date;
  now?: Date;
}): boolean {
  const now = params.now ?? new Date();
  if (params.consumedAt !== null) return false;
  if (params.attempts >= APP_CONFIG.otpMaxAttempts) return false;
  return params.expiresAt.getTime() > now.getTime();
}

export function isSameOriginRequest(originHeader: string | null, expectedOrigin: string): boolean {
  if (!originHeader) {
    // Non-browser API clients or same-origin navigation without Origin header.
    return true;
  }
  try {
    const incoming = new URL(originHeader);
    const expected = new URL(expectedOrigin);
    return incoming.origin === expected.origin;
  } catch {
    return false;
  }
}

export function summarizeUserAgent(raw: string | null): string {
  if (!raw) return "Browser session";
  if (/Edg\//i.test(raw)) return "Edge browser";
  if (/Chrome\//i.test(raw) && /Android/i.test(raw)) return "Chrome on Android";
  if (/Chrome\//i.test(raw)) return "Chrome browser";
  if (/Firefox\//i.test(raw)) return "Firefox browser";
  if (/Safari\//i.test(raw) && /iPhone|iPad/i.test(raw)) return "Safari on iOS";
  if (/Safari\//i.test(raw)) return "Safari browser";
  return "Browser session";
}
