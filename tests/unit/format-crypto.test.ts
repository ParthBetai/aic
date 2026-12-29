import { describe, expect, it } from "vitest";
import { formatInr, formatIstDate,
  formatIstDateTime, getInitials } from "@/lib/format";
import {
  buildTotpUri,
  computeTotpCode,
  decryptSecret,
  encryptSecret,
  generateNumericOtp,
  generateRecoveryCodes,
  generateTotpSecret,
  hmacSha256Hex,
  normalizeEmail,
  sha256Hex,
  timingSafeEqualHex,
  verifyTotpCodeWithStep,
} from "@/lib/crypto";

describe("format helpers", () => {
  it("formats whole rupees in Indian grouping", () => {
    expect(formatInr(1250000n)).toBe("₹12,50,000");
    expect(formatInr(0n)).toBe("₹0");
    expect(formatInr(10000000n)).toBe("₹1,00,00,000");
    expect(formatInr(950)).toBe("₹950");
  });

  it("formats UTC timestamps in Asia/Kolkata", () => {
    // 2026-12-23T20:00:00Z is 24 Dec 2026 in IST (+05:30)
    expect(formatIstDate("2026-12-23T20:00:00Z", "en-IN")).toContain("24 Dec 2026");
    expect(formatIstDateTime("2026-12-23T10:25:00Z", "hi-IN")).toBe("23 दिस॰ 2026, दोपहर\u00a03:55");
  });

  it("computes initials cleanly", () => {
    expect(getInitials("Sunita Rao")).toBe("SR");
    expect(getInitials("Farhan")).toBe("F");
    expect(getInitials("  ")).toBe("?");
  });
});

describe("crypto helpers", () => {
  it("generates six-digit numeric OTP codes", () => {
    for (let i = 0; i < 20; i += 1) {
      expect(generateNumericOtp(6)).toMatch(/^\d{6}$/);
    }
  });

  it("hashes and compares digests safely", () => {
    const a = hmacSha256Hex("123456", "test-secret");
    const b = sha256Hex("123456");
    expect(timingSafeEqualHex(a, a)).toBe(true);
    expect(timingSafeEqualHex(a, b)).toBe(false);
  });

  it("encrypts and decrypts TOTP secrets with AES-256-GCM", () => {
    const key = Buffer.alloc(32, 7).toString("base64");
    const secret = generateTotpSecret();
    const ciphertext = encryptSecret(secret, key);
    expect(ciphertext).not.toContain(secret);
    expect(decryptSecret(ciphertext, key)).toBe(secret);
  });

  it("computes and verifies RFC 6238 TOTP codes with drift window", () => {
    const secret = generateTotpSecret();
    const now = 1_798_000_000_000;
    const code = computeTotpCode(secret, now);
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTotpCodeWithStep(secret, code, now).valid).toBe(true);
    expect(verifyTotpCodeWithStep(secret, code, now + 29_000).valid).toBe(true);
    expect(verifyTotpCodeWithStep(secret, code, now + 120_000).valid).toBe(false);
    expect(verifyTotpCodeWithStep(secret, "abcdef", now).valid).toBe(false);
    expect(buildTotpUri({ issuer: "AIC Workspace", label: "admin@aic.test", secretBase32: secret })).toContain(
      "otpauth://totp/"
    );
  });

  it("generates recovery codes and normalizes email", () => {
    const codes = generateRecoveryCodes(8);
    expect(codes).toHaveLength(8);
    expect(new Set(codes).size).toBe(8);
    expect(normalizeEmail("  Meera@Example.IN ")).toBe("meera@example.in");
  });
});
