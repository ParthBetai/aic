import { once } from "node:events";
import net from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { computeHotpFromKey } from "@/lib/crypto";
import { buildHashedIpBucket, resolveTrustedClientIp } from "@/features/auth/rules";
import { neverLeft, sendEmail } from "@/lib/email";
import { getServerEnv, resetServerEnvCache } from "@/lib/env";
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

describe("settings at a public address", () => {
  const example = {
    APP_ORIGIN: "http://127.0.0.1:3000",
    DATABASE_URL: "postgres://aic_app:local_dev_app_change_me@127.0.0.1:5432/aic_workspace",
    DATABASE_AUTH_URL: "postgres://aic_auth:local_dev_auth_change_me@127.0.0.1:5432/aic_workspace",
    AUTH_SECRET: "replace-with-32-byte-random-base64-secret",
    MFA_ENCRYPTION_KEY: "replace-with-32-byte-random-base64-key",
    EMAIL_TRANSPORT: "file", EMAIL_FROM: "[AIC sender email]", SPEECH_SERVICE: "test", TRUST_PROXY: "false",
  };
  const read = (settings: Record<string, string>) => {
    for (const [name, value] of Object.entries({ ...example, ...settings })) vi.stubEnv(name, value);
    resetServerEnvCache();
    return getServerEnv();
  };
  afterEach(() => {
    vi.unstubAllEnvs();
    resetServerEnvCache();
  });

  it("accepts the example settings on this computer only", () => {
    expect(read({}).APP_ORIGIN).toBe(example.APP_ORIGIN);
    let reason = "";
    try {
      read({ APP_ORIGIN: "http://aic.example" });
    } catch (err) {
      reason = (err as Error).message;
    }
    for (const name of Object.keys(example)) expect(reason).toContain(`${name}:`);
    // The reason names the setting and never repeats its value.
    expect(reason).not.toContain("change_me");
    expect(() => read({ APP_ORIGIN: "" })).toThrow(/APP_ORIGIN/);
  });

  it("accepts a public address once every setting is its own", () => {
    const own = {
      APP_ORIGIN: "https://aic.example",
      DATABASE_URL: "postgres://aic_app:pw@db.example:5432/aic", DATABASE_AUTH_URL: "postgres://aic_auth:pw@db.example:5432/aic",
      AUTH_SECRET: "a".repeat(44), MFA_ENCRYPTION_KEY: "b".repeat(44),
      EMAIL_TRANSPORT: "smtp", SMTP_HOST: "smtp.example", EMAIL_FROM: "hello@aic.example", SPEECH_SERVICE: "off",
      TRUST_PROXY: "true", TRUSTED_PROXY_SECRET: "c".repeat(16),
    };
    expect(read(own).EMAIL_TRANSPORT).toBe("smtp");
    expect(() => read({ ...own, SPEECH_SERVICE: "test" })).toThrow(/SPEECH_SERVICE/);
    expect(() => read({ ...own, SMTP_HOST: "127.0.0.1", SMTP_PORT: "1025" })).toThrow(/SMTP_HOST/);
  });

  it("sends nothing to a mail server on another computer that offers no encryption", async () => {
    let heard = "";
    const server = net.createServer((socket) => {
      socket.on("error", () => undefined);
      socket.on("data", (data) => {
        heard += data;
        socket.write(/^EHLO/i.test(String(data)) ? "250 plain\r\n" : "502 no\r\n");
      });
      socket.write("220 plain\r\n");
    });
    // This computer again, by an address the app does not know as its own.
    server.listen(0, "127.0.0.2");
    await once(server, "listening");
    try {
      const port = String((server.address() as net.AddressInfo).port);
      read({ EMAIL_TRANSPORT: "smtp", EMAIL_FROM: "hello@aic.example", SMTP_HOST: "127.0.0.2", SMTP_PORT: port });
      const failure = await sendEmail({ to: "farhan@aic.test.invalid", subject: "x", text: "123456" }).catch((err: unknown) => err);
      expect(failure).toMatchObject({ code: "ETLS" });
      expect(neverLeft(failure)).toBe(true);
      expect(heard).toMatch(/^EHLO/i);
      expect(heard).not.toMatch(/farhan|123456/);
    } finally {
      server.close();
    }
  });
});
