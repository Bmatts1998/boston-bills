import { createHash, randomBytes } from "node:crypto";
import {
  EMAIL_CODE_ATTEMPTS,
  EMAIL_CODE_MINUTES,
  EMAIL_CODE_RESEND_SECONDS,
  PENDING_AUTH_MINUTES,
  TRUSTED_DEVICE_DAYS,
} from "./constants";
import { getPool } from "./db";
import { AppError, NotFoundError } from "./errors";
import { generateEmailCode, mailConfigured, maskEmail, sendMail } from "./mail";

export type CodePurpose = "signup" | "login" | "verify_email";

function hashCode(userId: string, purpose: string, code: string): string {
  return createHash("sha256")
    .update(`bills-code:${userId}:${purpose}:${code}`)
    .digest("hex");
}

export function hashOpaqueToken(token: string): string {
  return createHash("sha256").update(`bills-token:${token}`).digest("hex");
}

export function createOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

const purposeLabel: Record<CodePurpose, string> = {
  signup: "your Bills account",
  login: "your Bills login",
  verify_email: "your Bills email",
};

export async function sendEmailCode(
  userId: string,
  email: string,
  purpose: CodePurpose,
): Promise<{ emailMasked: string; sent: true }> {
  if (!mailConfigured()) {
    throw new AppError("Email sending isn’t set up yet. Ask the owner to add it in Settings.");
  }
  const recent = await getPool().query<{ created_at: Date }>(
    `SELECT created_at FROM email_codes
     WHERE user_id = $1 AND purpose = $2
     ORDER BY created_at DESC
     LIMIT 1`,
    [userId, purpose],
  );
  const last = recent.rows[0];
  if (last) {
    const elapsed = Date.now() - new Date(last.created_at).getTime();
    if (elapsed < EMAIL_CODE_RESEND_SECONDS * 1000) {
      const wait = Math.ceil((EMAIL_CODE_RESEND_SECONDS * 1000 - elapsed) / 1000);
      throw new AppError(`Wait ${wait} seconds before sending another code.`);
    }
  }

  const code = generateEmailCode();
  const expiresAt = new Date(Date.now() + EMAIL_CODE_MINUTES * 60 * 1000);
  await getPool().query(
    `UPDATE email_codes
     SET used_at = now()
     WHERE user_id = $1 AND purpose = $2 AND used_at IS NULL`,
    [userId, purpose],
  );
  await getPool().query(
    `INSERT INTO email_codes (user_id, email, purpose, code_hash, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [userId, email, purpose, hashCode(userId, purpose, code), expiresAt],
  );

  const subject = `Your Bills code is ${code}`;
  const text = [
    `Your verification code for ${purposeLabel[purpose]} is:`,
    "",
    `    ${code}`,
    "",
    `It expires in ${EMAIL_CODE_MINUTES} minutes and can be used once.`,
    "If you didn’t ask for this, you can ignore this email.",
  ].join("\n");
  await sendMail({ to: email, subject, text, code });
  return { emailMasked: maskEmail(email), sent: true };
}

export async function verifyEmailCode(
  userId: string,
  purpose: CodePurpose,
  rawCode: string,
): Promise<{ email: string }> {
  const code = rawCode.trim();
  if (!/^\d{6}$/.test(code)) {
    throw new AppError("Enter the 6-digit code from your email.");
  }
  const found = await getPool().query<{
    id: string;
    email: string;
    code_hash: string;
    attempts: number;
  }>(
    `SELECT id, email, code_hash, attempts
     FROM email_codes
     WHERE user_id = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > now()
     ORDER BY created_at DESC
     LIMIT 1`,
    [userId, purpose],
  );
  const row = found.rows[0];
  if (!row) throw new AppError("That code has expired. Send a new one.");
  if (row.attempts >= EMAIL_CODE_ATTEMPTS) {
    throw new AppError("Too many tries. Send a new code.");
  }
  const bumped = await getPool().query<{ attempts: number }>(
    `UPDATE email_codes SET attempts = attempts + 1
     WHERE id = $1 AND used_at IS NULL
     RETURNING attempts`,
    [row.id],
  );
  if ((bumped.rows[0]?.attempts ?? 0) > EMAIL_CODE_ATTEMPTS) {
    throw new AppError("Too many tries. Send a new code.");
  }
  if (row.code_hash !== hashCode(userId, purpose, code)) {
    throw new AppError("That code doesn’t match. Try again.");
  }
  await getPool().query(`UPDATE email_codes SET used_at = now() WHERE id = $1`, [row.id]);
  return { email: row.email };
}

export async function createPendingAuth(
  userId: string,
  purpose: CodePurpose,
): Promise<string> {
  const token = createOpaqueToken();
  const expiresAt = new Date(Date.now() + PENDING_AUTH_MINUTES * 60 * 1000);
  await getPool().query(
    `INSERT INTO pending_auth (token_hash, user_id, purpose, expires_at)
     VALUES ($1, $2, $3, $4)`,
    [hashOpaqueToken(token), userId, purpose, expiresAt],
  );
  return token;
}

export async function readPendingAuth(
  token: string | undefined | null,
  purpose?: CodePurpose,
): Promise<{ userId: string; purpose: CodePurpose } | null> {
  if (!token) return null;
  const result = await getPool().query<{ user_id: string; purpose: CodePurpose }>(
    `SELECT user_id, purpose FROM pending_auth
     WHERE token_hash = $1 AND expires_at > now()`,
    [hashOpaqueToken(token)],
  );
  const row = result.rows[0];
  if (!row) return null;
  if (purpose && row.purpose !== purpose) return null;
  return { userId: row.user_id, purpose: row.purpose };
}

export async function deletePendingAuth(token: string | undefined | null): Promise<void> {
  if (!token) return;
  await getPool().query(`DELETE FROM pending_auth WHERE token_hash = $1`, [
    hashOpaqueToken(token),
  ]);
}

export async function createTrustedDevice(userId: string): Promise<string> {
  const token = createOpaqueToken();
  const expiresAt = new Date(Date.now() + TRUSTED_DEVICE_DAYS * 24 * 60 * 60 * 1000);
  await getPool().query(
    `INSERT INTO trusted_devices (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [userId, hashOpaqueToken(token), expiresAt],
  );
  return token;
}

export async function trustedDeviceUserId(
  token: string | undefined | null,
): Promise<string | null> {
  if (!token) return null;
  const result = await getPool().query<{ user_id: string }>(
    `SELECT user_id FROM trusted_devices
     WHERE token_hash = $1 AND expires_at > now()`,
    [hashOpaqueToken(token)],
  );
  return result.rows[0]?.user_id ?? null;
}

export function pendingCookieOptions() {
  return {
    httpOnly: true as const,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: PENDING_AUTH_MINUTES * 60,
  };
}

export function trustedCookieOptions() {
  return {
    httpOnly: true as const,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: TRUSTED_DEVICE_DAYS * 24 * 60 * 60,
  };
}

export async function loadUserEmail(userId: string): Promise<{
  email: string | null;
  emailVerifiedAt: Date | null;
}> {
  const result = await getPool().query<{ email: string | null; email_verified_at: Date | null }>(
    `SELECT email, email_verified_at FROM users WHERE id = $1`,
    [userId],
  );
  const row = result.rows[0];
  if (!row) throw new NotFoundError();
  return { email: row.email, emailVerifiedAt: row.email_verified_at };
}

export async function latestUnusedCodeEmail(
  userId: string,
  purpose: CodePurpose,
): Promise<string | null> {
  const result = await getPool().query<{ email: string }>(
    `SELECT email FROM email_codes
     WHERE user_id = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > now()
     ORDER BY created_at DESC
     LIMIT 1`,
    [userId, purpose],
  );
  return result.rows[0]?.email ?? null;
}
