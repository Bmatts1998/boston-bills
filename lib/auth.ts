import { createHash, randomBytes } from "node:crypto";
import argon2, { type HashOptions } from "argon2";
import {
  LOGIN_ATTEMPT_LIMIT,
  LOGIN_WINDOW_MINUTES,
  loadSeedFromEnv,
} from "./constants";
import { todayInZone } from "./dates";
import {
  createPendingAuth,
  createTrustedDevice,
  sendEmailCode,
  trustedDeviceUserId,
} from "./codes";
import { getPool, withTransaction } from "./db";
import { AppError } from "./errors";
import { mailConfigured } from "./mail";
import { parseDisplayName, parsePassword } from "./validators";

export type Role = "owner" | "member" | "family";

export type User = {
  id: string;
  displayName: string;
  role: Role;
  canViewBills: boolean;
  email: string | null;
  emailVerified: boolean;
};

export const PENDING_COOKIE = "bills_pending";
export const TRUSTED_COOKIE = "bills_trusted";

export const COOKIE_NAME = "bills_session";
const NINETY_DAYS = 60 * 60 * 24 * 90;

export function sessionCookieOptions(maxAge = NINETY_DAYS) {
  return {
    httpOnly: true as const,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function hashIp(ip: string): string {
  return createHash("sha256").update(`bills-login:${ip}`).digest("hex");
}

function argonOptions(): HashOptions {
  const strong = process.env.NODE_ENV === "production";
  return {
    type: 2,
    memoryCost: strong ? 19456 : 8192,
    timeCost: strong ? 2 : 1,
    parallelism: 1,
  };
}

export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, argonOptions());
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | null = null;
function dummyPasswordHash(): Promise<string> {
  dummyHash ??= hashPassword("dummy-password-not-used");
  return dummyHash;
}

export function canManageBudget(user: User): boolean {
  return user.role === "owner" || user.role === "family";
}

export function canSeeBills(user: User): boolean {
  return canManageBudget(user) || user.canViewBills;
}

export function requiresEmailVerification(user: Pick<User, "role" | "emailVerified">): boolean {
  return user.role !== "owner" && !user.emailVerified;
}

export async function ownerId(): Promise<string | null> {
  const result = await getPool().query<{ id: string }>(
    `SELECT id FROM users WHERE role = 'owner' LIMIT 1`,
  );
  return result.rows[0]?.id ?? null;
}

export async function budgetScopeUserId(user: User): Promise<string | null> {
  if (canManageBudget(user)) return user.id;
  if (user.role === "member" && user.canViewBills) return ownerId();
  return null;
}

type UserRow = {
  id: string;
  display_name: string;
  role: Role;
  can_view_bills: boolean;
  email: string | null;
  email_verified_at: Date | null;
};

export function toUser(row: UserRow): User {
  return {
    id: row.id,
    displayName: row.display_name,
    role: row.role,
    canViewBills: row.can_view_bills,
    email: row.email,
    emailVerified: row.email_verified_at != null,
  };
}

const USER_COLUMNS = `id, display_name, role, can_view_bills, email, email_verified_at`;

export async function userFromSessionToken(
  token: string | undefined | null,
): Promise<User | null> {
  if (!token) return null;
  const result = await getPool().query<UserRow>(
    `SELECT u.id, u.display_name, u.role, u.can_view_bills, u.email, u.email_verified_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [hashToken(token)],
  );
  const row = result.rows[0];
  if (!row) return null;
  const user = toUser(row);
  if (requiresEmailVerification(user)) return null;
  return user;
}

export async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + NINETY_DAYS * 1000);
  await getPool().query(
    `INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
    [userId, hashToken(token), expiresAt],
  );
  return token;
}

export async function deleteSession(token: string | undefined | null): Promise<void> {
  if (!token) return;
  await getPool().query(`DELETE FROM sessions WHERE token_hash = $1`, [hashToken(token)]);
}

export async function ownerExists(): Promise<boolean> {
  const result = await getPool().query(`SELECT 1 FROM users WHERE role = 'owner' LIMIT 1`);
  return (result.rowCount ?? 0) > 0;
}

export async function ownerName(): Promise<string> {
  const result = await getPool().query<{ display_name: string }>(
    `SELECT display_name FROM users WHERE role = 'owner' LIMIT 1`,
  );
  return result.rows[0]?.display_name ?? "Boston";
}

export async function createOwner(
  displayName: string,
  password: string,
): Promise<{ id: string } | null> {
  const name = parseDisplayName(displayName);
  const parsed = parsePassword(password);
  const passwordHash = await hashPassword(parsed);
  return withTransaction(async (client) => {
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO users (display_name, password_hash, role, can_view_bills)
       SELECT $1, $2, 'owner', true
       WHERE NOT EXISTS (SELECT 1 FROM users WHERE role = 'owner')
       RETURNING id`,
      [name, passwordHash],
    );
    if ((inserted.rowCount ?? 0) === 0) return null;
    const id = inserted.rows[0].id;
    const seed = loadSeedFromEnv();
    const alreadySeeded = await client.query(
      `SELECT 1 FROM app_flags WHERE key = 'bills_seeded'
       UNION ALL
       SELECT 1 FROM bills
       LIMIT 1`,
    );
    if ((alreadySeeded.rowCount ?? 0) === 0) {
      for (const bill of seed.bills) {
        await client.query(
          `INSERT INTO bills (user_id, name, amount_cents, due_day, pay_url, autopay, paid_from)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [id, bill.name, bill.amountCents, bill.dueDay, bill.payUrl, bill.autopay, bill.paidFrom],
        );
      }
      await client.query(
        `INSERT INTO app_flags (key, value) VALUES ('bills_seeded', '1')
         ON CONFLICT (key) DO NOTHING`,
      );
    }
    const assetsSeeded = await client.query(
      `SELECT 1 FROM app_flags WHERE key = 'assets_seeded'
       UNION ALL
       SELECT 1 FROM assets
       LIMIT 1`,
    );
    let seededNetWorth = false;
    if ((assetsSeeded.rowCount ?? 0) === 0) {
      for (const asset of seed.assets) {
        await client.query(
          `INSERT INTO assets (user_id, name, category, value_cents, notes, locked, asset_key)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [id, asset.name, asset.category, asset.valueCents, asset.notes, asset.locked, asset.assetKey],
        );
      }
      await client.query(
        `INSERT INTO app_flags (key, value) VALUES ('assets_seeded', '1')
         ON CONFLICT (key) DO NOTHING`,
      );
      seededNetWorth = true;
    }
    const cashSeeded = await client.query(
      `SELECT 1 FROM app_flags WHERE key = 'cash_seeded'
       UNION ALL
       SELECT 1 FROM cash_accounts
       LIMIT 1`,
    );
    if ((cashSeeded.rowCount ?? 0) === 0) {
      for (const account of seed.cash) {
        await client.query(
          `INSERT INTO cash_accounts
             (user_id, name, balance_cents, account_kind, apy_bps, notes, locked, show_in_business, account_key)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            id,
            account.name,
            account.balanceCents,
            account.accountKind,
            account.apyBps,
            account.notes,
            account.locked,
            account.showInBusiness,
            account.accountKey,
          ],
        );
      }
      await client.query(
        `INSERT INTO app_flags (key, value) VALUES ('cash_seeded', '1')
         ON CONFLICT (key) DO NOTHING`,
      );
      seededNetWorth = true;
    }
    const debtsSeeded = await client.query(
      `SELECT 1 FROM app_flags WHERE key = 'debts_seeded'
       UNION ALL
       SELECT 1 FROM liabilities
       LIMIT 1`,
    );
    if ((debtsSeeded.rowCount ?? 0) === 0) {
      for (const debt of seed.debts) {
        await client.query(
          `INSERT INTO liabilities (user_id, name, balance_cents, notes) VALUES ($1, $2, $3, $4)`,
          [id, debt.name, debt.balanceCents, debt.notes],
        );
      }
      await client.query(
        `INSERT INTO app_flags (key, value) VALUES ('debts_seeded', '1')
         ON CONFLICT (key) DO NOTHING`,
      );
      seededNetWorth = true;
    }
    const unitsSeeded = await client.query(
      `SELECT 1 FROM app_flags WHERE key = 'business_units_seeded'
       UNION ALL
       SELECT 1 FROM business_units
       LIMIT 1`,
    );
    if ((unitsSeeded.rowCount ?? 0) === 0) {
      for (const unit of seed.businessUnits) {
        await client.query(
          `INSERT INTO business_units
             (user_id, name, unit_type, purchase_cents, expense_cents, expected_sale_cents, share_bps, status, notes)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            id,
            unit.name,
            unit.unitType,
            unit.purchaseCents,
            unit.expenseCents,
            unit.expectedSaleCents,
            unit.shareBps,
            unit.status,
            unit.notes,
          ],
        );
      }
      await client.query(
        `INSERT INTO app_flags (key, value) VALUES ('business_units_seeded', '1')
         ON CONFLICT (key) DO NOTHING`,
      );
      seededNetWorth = true;
    }
    if (seededNetWorth) {
      const { writeSnapshotFor } = await import("./networth");
      await writeSnapshotFor(
        {
          id,
          displayName: name,
          role: "owner",
          canViewBills: true,
          email: null,
          emailVerified: true,
        },
        todayInZone(),
        client,
      );
    }
    return { id };
  });
}

export async function ensureOwnerFromEnv(): Promise<void> {
  const password = process.env.OWNER_PASSWORD;
  if (!password) return;
  const name = parseDisplayName(process.env.OWNER_NAME?.trim() || "Boston");
  parsePassword(password);
  const existing = await getPool().query<{ id: string }>(
    `SELECT id FROM users WHERE role = 'owner' LIMIT 1`,
  );
  if ((existing.rowCount ?? 0) === 0) {
    await createOwner(name, password);
    return;
  }
  if (process.env.RESET_OWNER_PASSWORD === "true") {
    const passwordHash = await hashPassword(password);
    const id = existing.rows[0].id;
    await getPool().query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [
      passwordHash,
      id,
    ]);
    await getPool().query(`DELETE FROM sessions WHERE user_id = $1`, [id]);
  }
}

export type LoginResult =
  | { ok: true; token: string }
  | { ok: true; pendingToken: string; emailMasked: string }
  | { ok: false; error: string };

export async function login(
  nameOrEmail: string,
  password: string,
  ip: string,
  trustedToken?: string | null,
): Promise<LoginResult> {
  const ipHash = hashIp(ip);
  await getPool().query(
    `DELETE FROM login_attempts WHERE created_at < now() - interval '1 day'`,
  );
  const recent = await getPool().query<{ n: number }>(
    `SELECT count(*)::int AS n FROM login_attempts
     WHERE ip_hash = $1 AND created_at > now() - ($2 || ' minutes')::interval`,
    [ipHash, String(LOGIN_WINDOW_MINUTES)],
  );
  if ((recent.rows[0]?.n ?? 0) >= LOGIN_ATTEMPT_LIMIT) {
    return {
      ok: false,
      error: "Too many tries. Wait 15 minutes and try again.",
    };
  }

  const value = nameOrEmail.trim().replace(/\s+/g, " ");
  const passwordOk = password.length > 0 && password.length <= 200;
  const valueOk = value.length > 0 && value.length <= 254;
  const found = valueOk
    ? await getPool().query<UserRow & { password_hash: string }>(
        value.includes("@")
          ? `SELECT ${USER_COLUMNS}, password_hash FROM users WHERE lower(email) = lower($1)`
          : `SELECT ${USER_COLUMNS}, password_hash FROM users WHERE lower(display_name) = lower($1)`,
        [value.includes("@") ? value.toLowerCase() : value],
      )
    : { rows: [] as (UserRow & { password_hash: string })[] };

  const row = found.rows[0];
  const hash = row?.password_hash ?? (await dummyPasswordHash());
  const match = passwordOk ? await verifyPassword(hash, password) : false;
  if (!row || !match) {
    await getPool().query(`INSERT INTO login_attempts (ip_hash) VALUES ($1)`, [ipHash]);
    return { ok: false, error: "That name and password don’t match." };
  }

  await getPool().query(`DELETE FROM login_attempts WHERE ip_hash = $1`, [ipHash]);
  const user = toUser(row);

  if (requiresEmailVerification(user)) {
    if (user.email && mailConfigured()) {
      const sent = await sendEmailCode(user.id, user.email, "signup");
      const pendingToken = await createPendingAuth(user.id, "signup");
      return { ok: true, pendingToken, emailMasked: sent.emailMasked };
    }
    return {
      ok: false,
      error: "This account isn’t active yet. Finish the email code from your invite first.",
    };
  }

  if (user.emailVerified && user.email && mailConfigured()) {
    const trustedUser = await trustedDeviceUserId(trustedToken);
    if (trustedUser === user.id) {
      const token = await createSession(user.id);
      return { ok: true, token };
    }
    const sent = await sendEmailCode(user.id, user.email, "login");
    const pendingToken = await createPendingAuth(user.id, "login");
    return { ok: true, pendingToken, emailMasked: sent.emailMasked };
  }

  const token = await createSession(user.id);
  return { ok: true, token };
}

export async function issueTrustedDevice(userId: string): Promise<string> {
  return createTrustedDevice(userId);
}

export async function changePassword(
  userId: string,
  current: string,
  next: string,
): Promise<void> {
  const parsed = parsePassword(next);
  if (current === next) throw new AppError("Choose a different password.");
  const result = await getPool().query<{ password_hash: string }>(
    `SELECT password_hash FROM users WHERE id = $1`,
    [userId],
  );
  const row = result.rows[0];
  if (!row) throw new AppError("Couldn’t change that password.");
  const match = await verifyPassword(row.password_hash, current);
  if (!match) throw new AppError("The current password doesn’t match.");
  const passwordHash = await hashPassword(parsed);
  await getPool().query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [
    passwordHash,
    userId,
  ]);
  await getPool().query(`DELETE FROM sessions WHERE user_id = $1`, [userId]);
}

export async function getUserById(id: string): Promise<User | null> {
  const result = await getPool().query<UserRow>(
    `SELECT ${USER_COLUMNS} FROM users WHERE id = $1`,
    [id],
  );
  const row = result.rows[0];
  return row ? toUser(row) : null;
}

export async function emailInUse(email: string, exceptUserId?: string): Promise<boolean> {
  const result = await getPool().query<{ n: number }>(
    exceptUserId
      ? `SELECT count(*)::int AS n FROM users WHERE lower(email) = lower($1) AND id <> $2`
      : `SELECT count(*)::int AS n FROM users WHERE lower(email) = lower($1)`,
    exceptUserId ? [email, exceptUserId] : [email],
  );
  return (result.rows[0]?.n ?? 0) > 0;
}

export async function markEmailVerified(userId: string, email: string): Promise<void> {
  await getPool().query(
    `UPDATE users
     SET email = $2, email_verified_at = now()
     WHERE id = $1`,
    [userId, email],
  );
}

export function mailReadyForUser(user: Pick<User, "email" | "emailVerified">): boolean {
  return Boolean(user.emailVerified && user.email && mailConfigured());
}

export type MailStatus = {
  configured: boolean;
  hasEmail: boolean;
  emailVerified: boolean;
  email: string | null;
  twoFactorEnabled: boolean;
};

export function mailStatus(user: User): MailStatus {
  const configured = mailConfigured();
  return {
    configured,
    hasEmail: Boolean(user.email),
    emailVerified: user.emailVerified,
    email: user.email,
    twoFactorEnabled: Boolean(configured && user.emailVerified && user.email),
  };
}
