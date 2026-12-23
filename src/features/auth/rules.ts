import { APP_CONFIG } from "@/config/app";
import { hmacSha256Hex } from "@/lib/crypto";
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

/** Only names that read the same in every language. Empty when the browser is not one of these. */
export function summarizeUserAgent(raw: string | null): string {
  if (!raw) return "";
  if (/Edg\//i.test(raw)) return "Edge";
  if (/Chrome\//i.test(raw) && /Android/i.test(raw)) return "Chrome, Android";
  if (/Chrome\//i.test(raw)) return "Chrome";
  if (/Firefox\//i.test(raw)) return "Firefox";
  if (/Safari\//i.test(raw) && /iPhone|iPad/i.test(raw)) return "Safari, iOS";
  if (/Safari\//i.test(raw)) return "Safari";
  return "";
}

function isValidIpLiteral(candidate: string): boolean {
  return /^[0-9a-fA-F:.]{3,45}$/.test(candidate);
}

/**
 * Extracts client IP ONLY when TRUST_PROXY is enabled and the known proxy proof matches
 * (optional TRUSTED_PROXY_SECRET header or trusted proxy hop list). Spoofed X-Forwarded-For
 * headers from untrusted clients are ignored.
 */
export function resolveTrustedClientIp(params: {
  headers: Headers;
  trustProxy: boolean;
  trustedProxyIpsCsv: string;
  trustedProxySecret?: string | undefined;
}): string {
  if (!params.trustProxy) {
    return "direct-unproxied";
  }

  if (params.trustedProxySecret && params.trustedProxySecret.length > 0) {
    const proof = params.headers.get("x-trusted-proxy-secret");
    if (proof !== params.trustedProxySecret) {
      return "untrusted-proxy-fallback";
    }
  }

  const realIp = params.headers.get("x-real-ip")?.trim();
  if (realIp && isValidIpLiteral(realIp)) {
    return realIp;
  }

  const xff = params.headers.get("x-forwarded-for");
  if (!xff) {
    return "direct-unproxied";
  }

  const trustedSet = new Set(
    params.trustedProxyIpsCsv
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  );
  const hops = xff
    .split(",")
    .map((h) => h.trim())
    .filter(isValidIpLiteral);

  for (let i = hops.length - 1; i >= 0; i -= 1) {
    const hop = hops[i];
    if (hop && !trustedSet.has(hop)) {
      return hop;
    }
  }

  return hops[0] ?? "direct-unproxied";
}

/**
 * Produces a keyed HMAC bucket key so raw IP addresses are never stored in the database.
 */
export function buildHashedIpBucket(prefix: string, clientIp: string, authSecret: string): string {
  return `${prefix}:${hmacSha256Hex(`ip:${clientIp}`, authSecret)}`;
}
