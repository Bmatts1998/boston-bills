import { createHash, randomBytes } from "node:crypto";
import argon2, { type HashOptions } from "argon2";
import {
  LOGIN_ATTEMPT_LIMIT,
  LOGIN_WINDOW_MINUTES,
  loadSeedFromEnv,
} from "./constants";
import { isoDate, todayInZone } from "./dates";
import { getPool, withTransaction } from "./db";
import { AppError } from "./errors";
import { parseDisplayName, parsePassword } from "./validators";

export type User = {
  id: string;
  displayName: string;
  role: "owner" | "member";
  canViewBills: boolean;
};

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

export function canSeeBills(user: User): boolean {
  return user.role === "owner" || user.canViewBills;
}

type UserRow = {
  id: string;
  display_name: string;
  role: "owner" | "member";
  can_view_bills: boolean;
};

function toUser(row: UserRow): User {
  return {
    id: row.id,
    displayName: row.display_name,
    role: row.role,
    canViewBills: row.can_view_bills,
  };
}

export async function userFromSessionToken(
  token: string | undefined | null,
): Promise<User | null> {
  if (!token) return null;
  const result = await getPool().query<UserRow>(
    `SELECT u.id, u.display_name, u.role, u.can_view_bills
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [hashToken(token)],
  );
  const row = result.rows[0];
  return row ? toUser(row) : null;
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
          `INSERT INTO bills (name, amount_cents, due_day, pay_url, autopay, paid_from)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [bill.name, bill.amountCents, bill.dueDay, bill.payUrl, bill.autopay, bill.paidFrom],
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
          `INSERT INTO assets (name, category, value_cents, notes) VALUES ($1, $2, $3, $4)`,
          [asset.name, asset.category, asset.valueCents, asset.notes],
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
          `INSERT INTO cash_accounts (name, balance_cents, account_kind, apy_bps, notes)
           VALUES ($1, $2, $3, $4, $5)`,
          [account.name, account.balanceCents, account.accountKind, account.apyBps, account.notes],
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
          `INSERT INTO liabilities (name, balance_cents, notes) VALUES ($1, $2, $3)`,
          [debt.name, debt.balanceCents, debt.notes],
        );
      }
      await client.query(
        `INSERT INTO app_flags (key, value) VALUES ('debts_seeded', '1')
         ON CONFLICT (key) DO NOTHING`,
      );
      seededNetWorth = true;
    }
    if (seededNetWorth) {
      const totals = await client.query<{ assets: string; cash: string; liabilities: string }>(
        `SELECT
           COALESCE((SELECT SUM(value_cents) FROM assets), 0)::text AS assets,
           COALESCE((SELECT SUM(balance_cents) FROM cash_accounts), 0)::text AS cash,
           COALESCE((SELECT SUM(balance_cents) FROM liabilities), 0)::text AS liabilities`,
      );
      const assetsCents = Number(totals.rows[0].assets);
      const cashCents = Number(totals.rows[0].cash);
      const liabilitiesCents = Number(totals.rows[0].liabilities);
      await client.query(
        `INSERT INTO net_worth_snapshots
           (taken_on, assets_cents, cash_cents, liabilities_cents, net_worth_cents)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (taken_on) DO UPDATE SET
           assets_cents = EXCLUDED.assets_cents,
           cash_cents = EXCLUDED.cash_cents,
           liabilities_cents = EXCLUDED.liabilities_cents,
           net_worth_cents = EXCLUDED.net_worth_cents,
           recorded_at = now()`,
        [
          isoDate(todayInZone()),
          assetsCents,
          cashCents,
          liabilitiesCents,
          assetsCents + cashCents - liabilitiesCents,
        ],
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
  | { ok: false; error: string };

export async function login(
  name: string,
  password: string,
  ip: string,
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

  const displayName = name.trim().replace(/\s+/g, " ");
  const passwordOk = password.length > 0 && password.length <= 200;
  const nameOk = displayName.length > 0 && displayName.length <= 40;
  const found = nameOk
    ? await getPool().query<{ id: string; password_hash: string }>(
        `SELECT id, password_hash FROM users WHERE lower(display_name) = lower($1)`,
        [displayName],
      )
    : { rows: [] as { id: string; password_hash: string }[] };

  const row = found.rows[0];
  const hash = row?.password_hash ?? (await dummyPasswordHash());
  const match = passwordOk ? await verifyPassword(hash, password) : false;
  if (!row || !match) {
    await getPool().query(`INSERT INTO login_attempts (ip_hash) VALUES ($1)`, [ipHash]);
    return { ok: false, error: "That name and password don’t match." };
  }

  await getPool().query(`DELETE FROM login_attempts WHERE ip_hash = $1`, [ipHash]);
  const token = await createSession(row.id);
  return { ok: true, token };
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
