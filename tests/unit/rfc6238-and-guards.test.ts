import { describe, expect, it } from "vitest";
import { computeHotpFromKey } from "@/lib/crypto";
import { buildHashedIpBucket, resolveTrustedClientIp } from "@/features/auth/rules";
import { assertSafeSeedTarget } from "../../db/scripts/seed-guard";

// Official RFC 6238 Appendix B test vectors (SHA-1, ASCII key "12345678901234567890").
const RFC6238_SHA1_KEY = Buffer.from("12345678901234567890", "ascii");

const RFC6238_VECTORS: ReadonlyArray<{ unixSeconds: bigint; expected8: string }> = [
  { unixSeconds: 59n, expected8: "94287082" },
  { unixSeconds: 1111111109n, expected8: "07081804" },
  { unixSeconds: 1111111111n, expected8: "14050471" },
  { unixSeconds: 1234567890n, expected8: "89005924" },
  { unixSeconds: 2000000000n, expected8: "69279037" },
  { unixSeconds: 20000000000n, expected8: "65353130" },
];

describe("RFC 6238 TOTP test vectors", () => {
  it("matches all six published SHA-1 test vectors exactly", () => {
    for (const vector of RFC6238_SHA1_KEY.length > 0 ? RFC6238_VECTORS : []) {
      const counter = vector.unixSeconds / 30n;
      const generated = computeHotpFromKey(RFC6238_SHA1_KEY, counter, 8);
      expect(generated, `t=${vector.unixSeconds}`).toBe(vector.expected8);
      // Verify 6-digit truncation matches last 6 digits as well.
      const generated6 = computeHotpFromKey(RFC6238_SHA1_KEY, counter, 6);
      expect(generated6).toBe(vector.expected8.slice(-6));
    }
  });
});

describe("trusted proxy IP extraction and hashing", () => {
  it("ignores spoofed X-Forwarded-For when TRUST_PROXY is false", () => {
    const headers = new Headers({ "x-forwarded-for": "203.0.113.99" });
    expect(
      resolveTrustedClientIp({ headers, trustProxy: false, trustedProxyIpsCsv: "" })
    ).toBe("direct-unproxied");
  });

  it("ignores forwarded headers when proxy secret does not match", () => {
    const headers = new Headers({
      "x-real-ip": "203.0.113.5",
      "x-trusted-proxy-secret": "wrong",
    });
    expect(
      resolveTrustedClientIp({
        headers,
        trustProxy: true,
        trustedProxyIpsCsv: "",
        trustedProxySecret: "expected-secret",
      })
    ).toBe("untrusted-proxy-fallback");
  });

  it("extracts rightmost untrusted hop from X-Forwarded-For when proxy is trusted", () => {
    const headers = new Headers({
      "x-forwarded-for": "198.51.100.1, 203.0.113.7, 10.0.0.5",
      "x-trusted-proxy-secret": "expected-secret",
    });
    expect(
      resolveTrustedClientIp({
        headers,
        trustProxy: true,
        trustedProxyIpsCsv: "10.0.0.5",
        trustedProxySecret: "expected-secret",
      })
    ).toBe("203.0.113.7");
  });

  it("hashes IP bucket keys so raw IPs are never stored", () => {
    const bucket = buildHashedIpBucket("otp_req_ip", "203.0.113.42", "test-secret");
    expect(bucket.startsWith("otp_req_ip:")).toBe(true);
    expect(bucket).not.toContain("203.0.113.42");
  });
});

describe("seed target safety guard", () => {
  it("allows local test database targets", () => {
    expect(() =>
      assertSafeSeedTarget("postgres://aic_owner:pw@127.0.0.1:5432/aic_workspace", "development")
    ).not.toThrow();
    expect(() =>
      assertSafeSeedTarget("postgres://aic_owner:pw@localhost:5432/aic_test", "test")
    ).not.toThrow();
  });

  it("refuses production NODE_ENV, remote hosts, and unknown database names", () => {
    expect(() =>
      assertSafeSeedTarget("postgres://aic_owner:pw@127.0.0.1:5432/aic_workspace", "production")
    ).toThrow(/production/);
    expect(() =>
      assertSafeSeedTarget("postgres://aic_owner:pw@db.ap-south-1.supabase.co:5432/aic_workspace", "development")
    ).toThrow(/non-local/);
    expect(() =>
      assertSafeSeedTarget("postgres://aic_owner:pw@127.0.0.1:5432/aic_prod_live", "development")
    ).toThrow(/unrecognized/);
  });
});
