import crypto from "node:crypto";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function generateNumericOtp(digits = 6): string {
  const max = 10 ** digits;
  const value = crypto.randomInt(0, max);
  return String(value).padStart(digits, "0");
}

export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

export function hmacSha256Hex(value: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(value, "utf8").digest("hex");
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function normalizeEncryptionKey(keyBase64: string): Buffer {
  const buf = Buffer.from(keyBase64, "base64");
  if (buf.length === 32) return buf;
  return crypto.createHash("sha256").update(keyBase64, "utf8").digest();
}

export function encryptSecret(plaintext: string, keyBase64: string): string {
  const key = normalizeEncryptionKey(keyBase64);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("base64")}.${authTag.toString("base64")}.${encrypted.toString("base64")}`;
}

export function decryptSecret(encoded: string, keyBase64: string): string {
  const parts = encoded.split(".");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted secret format");
  }
  const [ivB64, tagB64, dataB64] = parts;
  if (!ivB64 || !tagB64 || !dataB64) {
    throw new Error("Incomplete encrypted secret payload");
  }
  const key = normalizeEncryptionKey(keyBase64);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(dataB64, "base64")), decipher.final()]);
  return decrypted.toString("utf8");
}

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Buffer {
  const cleaned = input.replace(/=+$/g, "").replace(/\s+/g, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const output: number[] = [];
  for (const char of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) {
      throw new Error("Invalid Base32 character");
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(output);
}

export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

export function computeHotpFromKey(key: Buffer, counter: bigint, digits = 6): string {
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(counter, 0);
  const hmac = crypto.createHmac("sha1", key).update(counterBuf).digest();
  const offset = (hmac[hmac.length - 1] ?? 0) & 0x0f;
  const binary =
    (((hmac[offset] ?? 0) & 0x7f) << 24) |
    (((hmac[offset + 1] ?? 0) & 0xff) << 16) |
    (((hmac[offset + 2] ?? 0) & 0xff) << 8) |
    ((hmac[offset + 3] ?? 0) & 0xff);
  return String(binary % 10 ** digits).padStart(digits, "0");
}

export function computeTotpCode(
  secretBase32: string,
  timestampMs = Date.now(),
  stepSeconds = 30,
  digits = 6
): string {
  const key = base32Decode(secretBase32);
  const counter = BigInt(Math.floor(timestampMs / 1000 / stepSeconds));
  return computeHotpFromKey(key, counter, digits);
}

export function verifyTotpCodeWithStep(
  secretBase32: string,
  candidate: string,
  timestampMs = Date.now(),
  windowSteps = 1
): { valid: true; matchedStep: bigint } | { valid: false } {
  const normalized = candidate.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(normalized)) return { valid: false };
  const baseStep = Math.floor(timestampMs / 1000 / 30);
  const key = base32Decode(secretBase32);

  for (let delta = -windowSteps; delta <= windowSteps; delta += 1) {
    const step = BigInt(baseStep + delta);
    const expected = computeHotpFromKey(key, step, 6);
    if (timingSafeEqualString(expected, normalized)) {
      return { valid: true, matchedStep: step };
    }
  }
  return { valid: false };
}

export function verifyTotpCode(
  secretBase32: string,
  candidate: string,
  timestampMs = Date.now(),
  windowSteps = 1
): boolean {
  return verifyTotpCodeWithStep(secretBase32, candidate, timestampMs, windowSteps).valid;
}

export function buildTotpUri(params: {
  issuer: string;
  label: string;
  secretBase32: string;
}): string {
  const issuerEncoded = encodeURIComponent(params.issuer);
  const labelEncoded = encodeURIComponent(params.label);
  return `otpauth://totp/${issuerEncoded}:${labelEncoded}?secret=${params.secretBase32}&issuer=${issuerEncoded}&algorithm=SHA1&digits=6&period=30`;
}

export function generateRecoveryCodes(count = 8): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const raw = crypto.randomBytes(5).toString("hex").toUpperCase();
    codes.push(`${raw.slice(0, 5)}-${raw.slice(5, 10)}`);
  }
  return codes;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
