import { randomBytes } from "node:crypto";
import { hashPassword, hashToken, type User } from "./auth";
import { INVITE_DAYS } from "./constants";
import { getPool, isUniqueViolation, withTransaction } from "./db";
import { AppError, NotFoundError } from "./errors";
import { isUuid, parseDisplayName, parsePassword } from "./validators";

export type OpenInvite = {
  id: string;
  createdAt: string;
  expiresAt: string;
};

export type Member = {
  id: string;
  displayName: string;
  canViewBills: boolean;
};

function assertOwner(user: User): void {
  if (user.role !== "owner") throw new NotFoundError();
}

export async function findOpenInvite(token: string): Promise<{ id: string } | null> {
  if (!token || token.length < 20 || token.length > 200) return null;
  const result = await getPool().query<{ id: string }>(
    `SELECT id FROM invites
     WHERE token_hash = $1
       AND used_at IS NULL
       AND revoked_at IS NULL
       AND expires_at > now()`,
    [hashToken(token)],
  );
  return result.rows[0] ?? null;
}

export async function createInvite(user: User): Promise<{
  token: string;
  expiresAt: Date;
  id: string;
}> {
  assertOwner(user);
  const count = await getPool().query<{ n: number }>(
    `SELECT count(*)::int AS n FROM invites
     WHERE revoked_at IS NULL AND used_at IS NULL AND expires_at > now()`,
  );
  if ((count.rows[0]?.n ?? 0) >= 20) {
    throw new AppError("Revoke an old invite before creating another.");
  }
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000);
  const inserted = await getPool().query<{ id: string }>(
    `INSERT INTO invites (token_hash, created_by, expires_at)
     VALUES ($1, $2, $3)
     RETURNING id`,
    [hashToken(token), user.id, expiresAt],
  );
  return { token, expiresAt, id: inserted.rows[0].id };
}

export async function revokeInvite(user: User, id: string): Promise<void> {
  assertOwner(user);
  if (!isUuid(id)) throw new NotFoundError();
  await getPool().query(
    `UPDATE invites
     SET revoked_at = now()
     WHERE id = $1 AND created_by = $2 AND used_at IS NULL AND revoked_at IS NULL`,
    [id, user.id],
  );
}

export async function listOpenInvites(user: User): Promise<OpenInvite[]> {
  assertOwner(user);
  const result = await getPool().query<{
    id: string;
    created_at: Date;
    expires_at: Date;
  }>(
    `SELECT id, created_at, expires_at
     FROM invites
     WHERE revoked_at IS NULL AND used_at IS NULL AND expires_at > now()
     ORDER BY created_at DESC`,
  );
  return result.rows.map((row) => ({
    id: row.id,
    createdAt: new Date(row.created_at).toISOString(),
    expiresAt: new Date(row.expires_at).toISOString(),
  }));
}

export async function listMembers(user: User): Promise<Member[]> {
  assertOwner(user);
  const result = await getPool().query<{
    id: string;
    display_name: string;
    can_view_bills: boolean;
  }>(
    `SELECT id, display_name, can_view_bills
     FROM users
     WHERE role = 'member'
     ORDER BY created_at`,
  );
  return result.rows.map((row) => ({
    id: row.id,
    displayName: row.display_name,
    canViewBills: row.can_view_bills,
  }));
}

export async function setMemberAccess(
  user: User,
  memberId: string,
  canView: boolean,
): Promise<void> {
  assertOwner(user);
  if (!isUuid(memberId)) throw new NotFoundError();
  const result = await getPool().query(
    `UPDATE users SET can_view_bills = $1 WHERE id = $2 AND role = 'member'`,
    [canView, memberId],
  );
  if ((result.rowCount ?? 0) !== 1) throw new NotFoundError();
}

export async function acceptInvite(
  token: string,
  name: string,
  password: string,
): Promise<{ id: string }> {
  const displayName = parseDisplayName(name);
  const parsedPassword = parsePassword(password);
  const open = await findOpenInvite(token);
  if (!open) throw new NotFoundError();
  const passwordHash = await hashPassword(parsedPassword);
  try {
    return await withTransaction(async (client) => {
      const invite = await client.query<{ id: string }>(
        `SELECT id FROM invites
         WHERE token_hash = $1
           AND used_at IS NULL
           AND revoked_at IS NULL
           AND expires_at > now()
         FOR UPDATE`,
        [hashToken(token)],
      );
      const row = invite.rows[0];
      if (!row) throw new NotFoundError();
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO users (display_name, password_hash, role, can_view_bills)
         VALUES ($1, $2, 'member', false)
         RETURNING id`,
        [displayName, passwordHash],
      );
      const userId = inserted.rows[0].id;
      const updated = await client.query(
        `UPDATE invites
         SET used_at = now(), used_by = $1
         WHERE id = $2 AND used_at IS NULL AND revoked_at IS NULL`,
        [userId, row.id],
      );
      if ((updated.rowCount ?? 0) !== 1) throw new NotFoundError();
      return { id: userId };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError("That name is already in use. Choose another.");
    }
    throw error;
  }
}
