import QRCode from "qrcode";
import { APP_CONFIG } from "@/config/app";
import {
  buildTotpUri,
  decryptSecret,
  encryptSecret,
  generateNumericOtp,
  generateOpaqueToken,
  generateRecoveryCodes,
  generateTotpSecret,
  hmacSha256Hex,
  normalizeEmail,
  sha256Hex,
  timingSafeEqualHex,
  verifyTotpCode,
} from "@/lib/crypto";
import { queryOne, withServiceJob } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { getServerEnv } from "@/lib/env";
import { readSessionCookie } from "@/features/auth/cookies";
import {
  consumeRateLimit,
  lookupSessionByTokenHash,
  writeAuditEvent,
} from "@/features/auth/repo";
import {
  computeNextIdleExpiry,
  computeOtpExpiry,
  isOtpUsable,
  isSessionActive,
  roleRequiresMfa,
  summarizeUserAgent,
} from "@/features/auth/rules";
import type { SessionUser, UserRole } from "@/features/auth/types";

export async function requestSignInOtp(emailInput: string): Promise<{ ok: true } | { ok: false; rateLimited: true }> {
  const env = getServerEnv();
  const emailNormalized = normalizeEmail(emailInput);
  const emailHash = sha256Hex(emailNormalized);

  const allowed = await withServiceJob("auth_otp_request", async (client) => {
    const withinLimit = await consumeRateLimit(client, `otp_req:${emailHash}`, 5, 15 * 60);
    if (!withinLimit) return { rateLimited: true as const };

    const account = await queryOne<{ id: string; email: string; language: string }>(
      client,
      `
      SELECT p.id, ce.email, p.language
      FROM contact_emails ce
      JOIN profiles p ON p.id = ce.person_id
      WHERE ce.email_normalized = $1
        AND p.status = 'active'
      `,
      [emailNormalized]
    );

    if (!account) {
      return { rateLimited: false as const, sendPayload: null };
    }

    const code = generateNumericOtp(6);
    const codeHash = hmacSha256Hex(`${emailNormalized}:${code}`, env.AUTH_SECRET);
    const expiresAt = computeOtpExpiry();

    await client.query(
      `UPDATE auth_otp_codes SET consumed_at = now() WHERE email_normalized = $1 AND consumed_at IS NULL`,
      [emailNormalized]
    );
    await client.query(
      `INSERT INTO auth_otp_codes (email_normalized, code_hash, expires_at) VALUES ($1, $2, $3)`,
      [emailNormalized, codeHash, expiresAt]
    );

    return {
      rateLimited: false as const,
      sendPayload: {
        to: account.email,
        code,
        language: account.language === "hi" ? "hi" : "en",
      },
    };
  });

  if (allowed.rateLimited) {
    return { ok: false, rateLimited: true };
  }

  if (allowed.sendPayload) {
    const isHindi = allowed.sendPayload.language === "hi";
    const subject = isHindi
      ? `${APP_CONFIG.productName} साइन-इन कोड`
      : `Your ${APP_CONFIG.productName} sign-in code`;
    const text = isHindi
      ? `आपका छह अंकों का साइन-इन कोड है: ${allowed.sendPayload.code}\n\nयह कोड 10 मिनट में समाप्त होगा और केवल एक बार काम करता है। यदि आपने यह अनुरोध नहीं किया है, तो इस ईमेल को अनदेखा करें।`
      : `Your six-digit sign-in code is: ${allowed.sendPayload.code}\n\nThis code expires in 10 minutes and works once. If you did not request it, ignore this email.`;
    await sendEmail({ to: allowed.sendPayload.to, subject, text });
  }

  return { ok: true };
}

export async function verifySignInOtp(params: {
  email: string;
  code: string;
  userAgent: string | null;
}): Promise<
  | { ok: true; rawToken: string; user: SessionUser }
  | { ok: false; reason: "invalid" | "rate_limited" }
> {
  const env = getServerEnv();
  const emailNormalized = normalizeEmail(params.email);
  const emailHash = sha256Hex(emailNormalized);

  return withServiceJob("auth_otp_verify", async (client) => {
    const withinLimit = await consumeRateLimit(client, `otp_ver:${emailHash}`, 10, 15 * 60);
    if (!withinLimit) {
      return { ok: false as const, reason: "rate_limited" as const };
    }

    const otpRow = await queryOne<{
      id: string;
      code_hash: string;
      attempts: number;
      expires_at: Date;
      consumed_at: Date | null;
    }>(
      client,
      `
      SELECT id, code_hash, attempts, expires_at, consumed_at
      FROM auth_otp_codes
      WHERE email_normalized = $1
      ORDER BY created_at DESC
      LIMIT 1
      FOR UPDATE
      `,
      [emailNormalized]
    );

    if (
      !otpRow ||
      !isOtpUsable({
        attempts: otpRow.attempts,
        consumedAt: otpRow.consumed_at,
        expiresAt: otpRow.expires_at,
      })
    ) {
      return { ok: false as const, reason: "invalid" as const };
    }

    const expectedHash = hmacSha256Hex(`${emailNormalized}:${params.code.trim()}`, env.AUTH_SECRET);
    if (!timingSafeEqualHex(otpRow.code_hash, expectedHash)) {
      await client.query(`UPDATE auth_otp_codes SET attempts = attempts + 1 WHERE id = $1`, [otpRow.id]);
      return { ok: false as const, reason: "invalid" as const };
    }

    await client.query(`UPDATE auth_otp_codes SET consumed_at = now() WHERE id = $1`, [otpRow.id]);

    const account = await queryOne<{
      id: string;
      full_name: string;
      role: UserRole;
      language: "en" | "hi";
      mfa_enrolled_at: Date | null;
    }>(
      client,
      `
      SELECT p.id, p.full_name, p.role, p.language, m.enrolled_at AS mfa_enrolled_at
      FROM contact_emails ce
      JOIN profiles p ON p.id = ce.person_id
      LEFT JOIN auth_mfa m ON m.person_id = p.id
      WHERE ce.email_normalized = $1
        AND p.status = 'active'
      `,
      [emailNormalized]
    );

    if (!account) {
      return { ok: false as const, reason: "invalid" as const };
    }

    const rawToken = generateOpaqueToken(32);
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = computeNextIdleExpiry();
    const sessionRow = await queryOne<{ id: string }>(
      client,
      `
      INSERT INTO auth_sessions (person_id, token_hash, expires_at, user_agent_summary)
      VALUES ($1, $2, $3, $4)
      RETURNING id
      `,
      [account.id, tokenHash, expiresAt, summarizeUserAgent(params.userAgent)]
    );

    if (!sessionRow) {
      throw new Error("Failed to create session record.");
    }

    await writeAuditEvent(client, {
      actorId: account.id,
      action: "sign_in_otp",
      recordType: "auth_sessions",
      recordId: sessionRow.id,
    });

    const mfaRequired = roleRequiresMfa(account.role);
    return {
      ok: true as const,
      rawToken,
      user: {
        id: account.id,
        sessionId: sessionRow.id,
        fullName: account.full_name,
        role: account.role,
        language: account.language,
        mfaVerified: false,
        mfaRequired,
        mfaEnrolled: account.mfa_enrolled_at !== null,
      },
    };
  });
}

export async function getCurrentSessionUser(rawTokenOverride?: string | null): Promise<SessionUser | null> {
  const rawToken = rawTokenOverride !== undefined ? rawTokenOverride : await readSessionCookie();
  if (!rawToken) return null;
  const tokenHash = sha256Hex(rawToken);
  const record = await lookupSessionByTokenHash(tokenHash);
  if (!record) return null;

  if (
    !isSessionActive({
      revokedAt: record.revoked_at,
      expiresAt: record.expires_at,
      profileStatus: record.status,
    })
  ) {
    return null;
  }

  // Slide idle window forward on valid requests.
  await withServiceJob("auth_session_lookup", async (client) => {
    await client.query(
      `UPDATE auth_sessions SET last_seen_at = now(), expires_at = $1 WHERE id = $2`,
      [computeNextIdleExpiry(), record.session_id]
    );
  });

  const mfaRequired = roleRequiresMfa(record.role);
  return {
    id: record.person_id,
    sessionId: record.session_id,
    fullName: record.full_name,
    role: record.role,
    language: record.language === "hi" ? "hi" : "en",
    mfaVerified: record.mfa_verified_at !== null,
    mfaRequired,
    mfaEnrolled: record.mfa_enrolled_at !== null,
  };
}

export async function beginMfaEnrollment(user: SessionUser): Promise<{
  alreadyEnrolled: boolean;
  secretBase32?: string;
  qrDataUrl?: string;
}> {
  const env = getServerEnv();
  const result = await withServiceJob("auth_mfa", async (client) => {
    const existing = await queryOne<{
      secret_encrypted: string;
      enrolled_at: Date | null;
    }>(client, `SELECT secret_encrypted, enrolled_at FROM auth_mfa WHERE person_id = $1`, [user.id]);

    if (existing?.enrolled_at) {
      return { alreadyEnrolled: true as const };
    }

    const emailRow = await queryOne<{ email: string }>(
      client,
      `SELECT email FROM contact_emails WHERE person_id = $1`,
      [user.id]
    );
    const label = emailRow?.email ?? user.id;

    let secretBase32: string;
    if (existing) {
      secretBase32 = decryptSecret(existing.secret_encrypted, env.MFA_ENCRYPTION_KEY);
    } else {
      secretBase32 = generateTotpSecret();
      const encrypted = encryptSecret(secretBase32, env.MFA_ENCRYPTION_KEY);
      await client.query(
        `INSERT INTO auth_mfa (person_id, secret_encrypted) VALUES ($1, $2)`,
        [user.id, encrypted]
      );
    }

    const uri = buildTotpUri({
      issuer: APP_CONFIG.productName,
      label,
      secretBase32,
    });
    const qrDataUrl = await QRCode.toDataURL(uri, { margin: 1, width: 200 });
    return { alreadyEnrolled: false as const, secretBase32, qrDataUrl };
  });

  return result;
}

export async function verifyMfaForSession(params: {
  user: SessionUser;
  code: string;
}): Promise<
  | { ok: true; recoveryCodesShownOnce?: string[] }
  | { ok: false; reason: "invalid" | "rate_limited" | "not_started" }
> {
  const env = getServerEnv();
  return withServiceJob("auth_mfa", async (client) => {
    const withinLimit = await consumeRateLimit(client, `mfa:${params.user.id}`, 8, 15 * 60);
    if (!withinLimit) {
      return { ok: false as const, reason: "rate_limited" as const };
    }

    const mfaRow = await queryOne<{
      secret_encrypted: string;
      recovery_code_hashes: string[];
      enrolled_at: Date | null;
    }>(
      client,
      `SELECT secret_encrypted, recovery_code_hashes, enrolled_at FROM auth_mfa WHERE person_id = $1 FOR UPDATE`,
      [params.user.id]
    );
    if (!mfaRow) {
      return { ok: false as const, reason: "not_started" as const };
    }

    const normalized = params.code.trim().toUpperCase();
    const secretBase32 = decryptSecret(mfaRow.secret_encrypted, env.MFA_ENCRYPTION_KEY);

    let matched = verifyTotpCode(secretBase32, normalized);
    let updatedRecoveryHashes = mfaRow.recovery_code_hashes;

    if (!matched && mfaRow.enrolled_at !== null) {
      const candidateHash = hmacSha256Hex(normalized, env.AUTH_SECRET);
      const matchIndex = mfaRow.recovery_code_hashes.findIndex((h) =>
        timingSafeEqualHex(h, candidateHash)
      );
      if (matchIndex !== -1) {
        matched = true;
        updatedRecoveryHashes = mfaRow.recovery_code_hashes.filter((_, idx) => idx !== matchIndex);
        await client.query(`UPDATE auth_mfa SET recovery_code_hashes = $1 WHERE person_id = $2`, [
          updatedRecoveryHashes,
          params.user.id,
        ]);
      }
    }

    if (!matched) {
      return { ok: false as const, reason: "invalid" as const };
    }

    let recoveryCodesShownOnce: string[] | undefined;
    if (mfaRow.enrolled_at === null) {
      const freshCodes = generateRecoveryCodes(8);
      const hashed = freshCodes.map((c) => hmacSha256Hex(c.toUpperCase(), env.AUTH_SECRET));
      await client.query(
        `UPDATE auth_mfa SET enrolled_at = now(), recovery_code_hashes = $1 WHERE person_id = $2`,
        [hashed, params.user.id]
      );
      recoveryCodesShownOnce = freshCodes;
    }

    await client.query(`UPDATE auth_sessions SET mfa_verified_at = now() WHERE id = $1`, [
      params.user.sessionId,
    ]);
    await writeAuditEvent(client, {
      actorId: params.user.id,
      action: mfaRow.enrolled_at === null ? "mfa_enrolled" : "mfa_verified",
      recordType: "auth_sessions",
      recordId: params.user.sessionId,
    });

    return recoveryCodesShownOnce
      ? { ok: true as const, recoveryCodesShownOnce }
      : { ok: true as const };
  });
}

export async function revokeCurrentSession(rawToken: string): Promise<void> {
  const tokenHash = sha256Hex(rawToken);
  await withServiceJob("auth_session_revoke", async (client) => {
    const row = await queryOne<{ id: string; person_id: string }>(
      client,
      `UPDATE auth_sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL RETURNING id, person_id`,
      [tokenHash]
    );
    if (row) {
      await writeAuditEvent(client, {
        actorId: row.person_id,
        action: "sign_out",
        recordType: "auth_sessions",
        recordId: row.id,
      });
    }
  });
}

export async function createInvitation(params: {
  adminUserId: string;
  email: string;
  role: UserRole;
  startupId?: string | undefined;
}): Promise<{ id: string; joinUrl: string }> {
  const env = getServerEnv();
  const emailNormalized = normalizeEmail(params.email);
  const rawToken = generateOpaqueToken(32);
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + APP_CONFIG.invitationExpiryDays * 24 * 60 * 60 * 1000);

  const created = await withServiceJob("admin_invite_create", async (client) => {
    const row = await queryOne<{ id: string }>(
      client,
      `
      INSERT INTO invitations (email_normalized, token_hash, role, startup_id, expires_at, invited_by)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING id
      `,
      [emailNormalized, tokenHash, params.role, params.startupId ?? null, expiresAt, params.adminUserId]
    );
    if (!row) throw new Error("Failed to insert invitation.");
    await writeAuditEvent(client, {
      actorId: params.adminUserId,
      action: "invitation_created",
      recordType: "invitations",
      recordId: row.id,
    });
    return row;
  });

  const joinUrl = `${env.APP_ORIGIN}/join?token=${encodeURIComponent(rawToken)}`;
  await sendEmail({
    to: emailNormalized,
    subject: `Invitation to ${APP_CONFIG.productName}`,
    text: `You have been invited to join ${APP_CONFIG.productName}.\n\nOpen this link to review the notice and create your account (valid for ${APP_CONFIG.invitationExpiryDays} days):\n${joinUrl}\n\nDo not forward this link.`,
  });

  return { id: created.id, joinUrl };
}

export async function lookupInvitationByToken(rawToken: string): Promise<{
  valid: boolean;
  role?: UserRole;
  noticeVersion?: string;
  noticeBodyEn?: string;
  noticeBodyHi?: string;
}> {
  const tokenHash = sha256Hex(rawToken.trim());
  return withServiceJob("invite_lookup", async (client) => {
    const inv = await queryOne<{
      id: string;
      role: UserRole;
      expires_at: Date;
      accepted_at: Date | null;
      revoked_at: Date | null;
    }>(
      client,
      `SELECT id, role, expires_at, accepted_at, revoked_at FROM invitations WHERE token_hash = $1`,
      [tokenHash]
    );

    if (!inv || inv.accepted_at || inv.revoked_at || inv.expires_at.getTime() <= Date.now()) {
      return { valid: false };
    }

    const notices = await client.query<{ version: string; language: string; body: string }>(
      `
      SELECT version, language, body
      FROM notices
      ORDER BY published_at DESC
      LIMIT 4
      `
    );
    const enNotice = notices.rows.find((n) => n.language === "en");
    const hiNotice = notices.rows.find((n) => n.language === "hi");

    return {
      valid: true,
      role: inv.role,
      noticeVersion: enNotice?.version ?? "1.0-draft",
      noticeBodyEn: enNotice?.body ?? "[AIC privacy notice placeholder]",
      noticeBodyHi: hiNotice?.body ?? "[AIC privacy notice placeholder]",
    };
  });
}

export async function acceptInvitation(params: {
  token: string;
  fullName: string;
  language: "en" | "hi";
  adultConfirmed: boolean;
  consentPhoneReminders: boolean;
  consentSpeechToText: boolean;
  phone?: string | undefined;
  userAgent: string | null;
}): Promise<
  | { ok: true; rawToken: string; user: SessionUser }
  | { ok: false; reason: "invalid_invite" | "adult_required" | "email_exists" }
> {
  if (!params.adultConfirmed) {
    // Store nothing if age confirmation is missing.
    return { ok: false, reason: "adult_required" };
  }

  const tokenHash = sha256Hex(params.token.trim());
  return withServiceJob("invite_accept", async (client) => {
    const inv = await queryOne<{
      id: string;
      email_normalized: string;
      role: UserRole;
      startup_id: string | null;
      expires_at: Date;
      accepted_at: Date | null;
      revoked_at: Date | null;
    }>(
      client,
      `
      SELECT id, email_normalized, role, startup_id, expires_at, accepted_at, revoked_at
      FROM invitations
      WHERE token_hash = $1
      FOR UPDATE
      `,
      [tokenHash]
    );

    if (!inv || inv.accepted_at || inv.revoked_at || inv.expires_at.getTime() <= Date.now()) {
      return { ok: false as const, reason: "invalid_invite" as const };
    }

    const existingEmail = await queryOne<{ id: string }>(
      client,
      `SELECT id FROM contact_emails WHERE email_normalized = $1`,
      [inv.email_normalized]
    );
    if (existingEmail) {
      return { ok: false as const, reason: "email_exists" as const };
    }

    const latestNotice = await queryOne<{ version: string }>(
      client,
      `SELECT version FROM notices ORDER BY published_at DESC LIMIT 1`,
      []
    );
    const noticeVersion = latestNotice?.version ?? "1.0-draft";

    const profile = await queryOne<{ id: string }>(
      client,
      `
      INSERT INTO profiles (full_name, role, status, language, adult_confirmed_at, accepted_notice_version)
      VALUES ($1, $2, 'active', $3, now(), $4)
      RETURNING id
      `,
      [params.fullName.trim(), inv.role, params.language, noticeVersion]
    );
    if (!profile) throw new Error("Failed to create profile.");

    await client.query(
      `INSERT INTO contact_emails (person_id, email, email_normalized) VALUES ($1, $2, $2)`,
      [profile.id, inv.email_normalized]
    );

    if (params.phone && params.phone.trim().length > 0) {
      await client.query(`INSERT INTO contact_phones (person_id, phone) VALUES ($1, $2)`, [
        profile.id,
        params.phone.trim(),
      ]);
    }

    // Record explicit consent choices (optional boxes default to withdrawn/not granted).
    await client.query(
      `INSERT INTO consents (person_id, purpose, notice_version, choice) VALUES ($1, 'phone_reminders', $2, $3), ($1, 'speech_to_text', $2, $4)`,
      [
        profile.id,
        noticeVersion,
        params.consentPhoneReminders ? "granted" : "withdrawn",
        params.consentSpeechToText ? "granted" : "withdrawn",
      ]
    );

    if (inv.startup_id && inv.role === "founder") {
      await client.query(
        `INSERT INTO startup_members (startup_id, founder_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [inv.startup_id, profile.id]
      );
    }

    await client.query(`UPDATE invitations SET accepted_at = now() WHERE id = $1`, [inv.id]);

    const rawSessionToken = generateOpaqueToken(32);
    const sessionHash = sha256Hex(rawSessionToken);
    const sessionRow = await queryOne<{ id: string }>(
      client,
      `
      INSERT INTO auth_sessions (person_id, token_hash, expires_at, user_agent_summary)
      VALUES ($1, $2, $3, $4)
      RETURNING id
      `,
      [profile.id, sessionHash, computeNextIdleExpiry(), summarizeUserAgent(params.userAgent)]
    );
    if (!sessionRow) throw new Error("Failed to create session.");

    await writeAuditEvent(client, {
      actorId: profile.id,
      action: "invitation_accepted",
      recordType: "profiles",
      recordId: profile.id,
    });

    const mfaRequired = roleRequiresMfa(inv.role);
    return {
      ok: true as const,
      rawToken: rawSessionToken,
      user: {
        id: profile.id,
        sessionId: sessionRow.id,
        fullName: params.fullName.trim(),
        role: inv.role,
        language: params.language,
        mfaVerified: false,
        mfaRequired,
        mfaEnrolled: false,
      },
    };
  });
}
