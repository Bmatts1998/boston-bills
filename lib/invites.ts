import { randomBytes } from "node:crypto";
import { emailInUse, hashPassword, hashToken, type User } from "./auth";
import { createPendingAuth, sendEmailCode } from "./codes";
import { INVITE_DAYS, type InviteKind } from "./constants";
import { getPool, isUniqueViolation, withTransaction } from "./db";
import { AppError, NotFoundError } from "./errors";
import { mailConfigured } from "./mail";
import { isUuid, parseDisplayName, parseEmail, parsePassword } from "./validators";

export type OpenInvite = {
  id: string;
  kind: InviteKind;
  createdAt: string;
  expiresAt: string;
};

export type Member = {
  id: string;
  displayName: string;
  role: "member" | "family";
  email: string | null;
  emailVerified: boolean;
  canViewBills: boolean;
};

function assertOwner(user: User): void {
  if (user.role !== "owner") throw new NotFoundError();
}

export async function findOpenInvite(
  token: string,
): Promise<{ id: string; kind: InviteKind } | null> {
  if (!token || token.length < 20 || token.length > 200) return null;
  const result = await getPool().query<{ id: string; kind: InviteKind }>(
    `SELECT id, kind FROM invites
     WHERE token_hash = $1
       AND used_at IS NULL
       AND revoked_at IS NULL
       AND expires_at > now()`,
    [hashToken(token)],
  );
  return result.rows[0] ?? null;
}

export async function createInvite(
  user: User,
  kind: InviteKind = "viewer",
): Promise<{
  token: string;
  expiresAt: Date;
  id: string;
  kind: InviteKind;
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
    `INSERT INTO invites (token_hash, created_by, expires_at, kind)
     VALUES ($1, $2, $3, $4)
     RETURNING id`,
    [hashToken(token), user.id, expiresAt, kind],
  );
  return { token, expiresAt, id: inserted.rows[0].id, kind };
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
    kind: InviteKind;
    created_at: Date;
    expires_at: Date;
  }>(
    `SELECT id, kind, created_at, expires_at
     FROM invites
     WHERE revoked_at IS NULL AND used_at IS NULL AND expires_at > now()
     ORDER BY created_at DESC`,
  );
  return result.rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    createdAt: new Date(row.created_at).toISOString(),
    expiresAt: new Date(row.expires_at).toISOString(),
  }));
}

export async function listMembers(user: User): Promise<Member[]> {
  assertOwner(user);
  const result = await getPool().query<{
    id: string;
    display_name: string;
    role: "member" | "family";
    email: string | null;
    email_verified_at: Date | null;
    can_view_bills: boolean;
  }>(
    `SELECT id, display_name, role, email, email_verified_at, can_view_bills
     FROM users
     WHERE role IN ('member', 'family')
     ORDER BY created_at`,
  );
  return result.rows.map((row) => ({
    id: row.id,
    displayName: row.display_name,
    role: row.role,
    email: row.email,
    emailVerified: row.email_verified_at != null,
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
  emailInput: string,
): Promise<{ id: string; pendingToken: string; emailMasked: string }> {
  if (!mailConfigured()) {
    throw new AppError("Email isn’t set up yet. Ask the owner to add it in Settings.");
  }
  const displayName = parseDisplayName(name);
  const parsedPassword = parsePassword(password);
  const email = parseEmail(emailInput);
  if (await emailInUse(email)) {
    throw new AppError("That email is already in use. Choose another.");
  }
  const open = await findOpenInvite(token);
  if (!open) throw new NotFoundError();
  const passwordHash = await hashPassword(parsedPassword);
  const role = open.kind === "family" ? "family" : "member";
  try {
    const created = await withTransaction(async (client) => {
      const invite = await client.query<{ id: string; kind: InviteKind }>(
        `SELECT id, kind FROM invites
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
        `INSERT INTO users (display_name, password_hash, role, can_view_bills, email)
         VALUES ($1, $2, $3, false, $4)
         RETURNING id`,
        [displayName, passwordHash, role, email],
      );
      return { id: inserted.rows[0].id, inviteId: row.id };
    });

    let sent;
    try {
      sent = await sendEmailCode(created.id, email, "signup");
    } catch (error) {
      await getPool().query(`DELETE FROM users WHERE id = $1 AND email_verified_at IS NULL`, [
        created.id,
      ]);
      throw error;
    }

    const used = await getPool().query(
      `UPDATE invites
       SET used_at = now(), used_by = $1
       WHERE id = $2 AND used_at IS NULL AND revoked_at IS NULL`,
      [created.id, created.inviteId],
    );
    if ((used.rowCount ?? 0) !== 1) {
      await getPool().query(`DELETE FROM users WHERE id = $1 AND email_verified_at IS NULL`, [
        created.id,
      ]);
      throw new NotFoundError();
    }
    const pendingToken = await createPendingAuth(created.id, "signup");
    return { id: created.id, pendingToken, emailMasked: sent.emailMasked };
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError("That name or email is already in use. Choose another.");
    }
    throw error;
  }
}
