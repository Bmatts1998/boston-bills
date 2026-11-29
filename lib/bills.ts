import { budgetScopeUserId, canManageBudget, type User } from "./auth";
import { getPool } from "./db";
import { cycleActive } from "./billing";
import { clampDay, isoDate, parseISODate, timeZone, todayInZone, type YMD } from "./dates";
import { NotFoundError } from "./errors";
import { isUuid } from "./validators";

export type BillRecord = {
  id: string;
  name: string;
  amountCents: number | null;
  dueDay: number;
  payUrl: string | null;
  autopay: boolean;
  paidFrom: string | null;
  paidAt: string | null;
  startsOn: string | null;
};

type BillRow = {
  id: string;
  name: string;
  amount_cents: string | null;
  due_day: number;
  pay_url: string | null;
  autopay: boolean;
  paid_from: string | null;
  paid_at: Date | null;
  starts_on: string | Date | null;
};

function toBill(row: BillRow): BillRecord {
  return {
    id: row.id,
    name: row.name,
    amountCents: row.amount_cents == null ? null : Number(row.amount_cents),
    dueDay: row.due_day,
    payUrl: row.pay_url,
    autopay: row.autopay,
    paidFrom: row.paid_from,
    paidAt: row.paid_at ? new Date(row.paid_at).toISOString() : null,
    startsOn: parseISODate(row.starts_on) ? isoDate(parseISODate(row.starts_on) as YMD) : null,
  };
}

function assertBudgetUser(user: User): void {
  if (!canManageBudget(user)) throw new NotFoundError();
}

export async function applyAutopay(
  userId: string,
  year: number,
  month: number,
  today = todayInZone(),
): Promise<void> {
  if (year !== today.year || month !== today.month) return;
  const due = await getPool().query<{ id: string; due_day: number; starts_on: string | Date | null }>(
    `SELECT id, due_day, starts_on FROM bills WHERE autopay = true AND user_id = $1`,
    [userId],
  );
  for (const bill of due.rows) {
    const day = clampDay(year, month, bill.due_day);
    if (today.day < day) continue;
    if (!cycleActive(year, month, bill.due_day, parseISODate(bill.starts_on))) continue;
    await getPool().query(
      `INSERT INTO payments (bill_id, year, month, paid_at)
       SELECT $1, $2, $3, (($4::date + time '12:00') AT TIME ZONE $5)
       WHERE NOT EXISTS (
         SELECT 1 FROM autopay_skips
         WHERE bill_id = $1 AND year = $2 AND month = $3
       )
       ON CONFLICT (bill_id, year, month) DO NOTHING`,
      [bill.id, year, month, isoDate({ year, month, day }), timeZone()],
    );
  }
}

export async function listBills(
  user: User,
  year: number,
  month: number,
  today?: YMD,
): Promise<BillRecord[]> {
  const ownerId = await budgetScopeUserId(user);
  if (!ownerId) return [];
  const current = today ?? todayInZone();
  if (year === current.year && month === current.month) {
    await applyAutopay(ownerId, year, month, current);
  }
  const result = await getPool().query<BillRow>(
    `SELECT b.id, b.name, b.amount_cents, b.due_day, b.pay_url, b.autopay, b.paid_from, p.paid_at, b.starts_on
     FROM bills b
     LEFT JOIN payments p
       ON p.bill_id = b.id AND p.year = $1 AND p.month = $2
     WHERE b.user_id = $3`,
    [year, month, ownerId],
  );
  return result.rows.map(toBill);
}

export async function getBill(user: User, id: string): Promise<BillRecord | null> {
  if (!isUuid(id)) return null;
  if (!canManageBudget(user)) return null;
  const result = await getPool().query<BillRow>(
    `SELECT id, name, amount_cents, due_day, pay_url, autopay, paid_from, NULL::timestamptz AS paid_at, starts_on
     FROM bills WHERE id = $1 AND user_id = $2`,
    [id, user.id],
  );
  const row = result.rows[0];
  return row ? toBill(row) : null;
}

export async function saveBill(
  user: User,
  input: {
    id?: string;
    name: string;
    amountCents: number | null;
    dueDay: number;
    payUrl: string | null;
    autopay: boolean;
    paidFrom: string | null;
  },
): Promise<void> {
  assertBudgetUser(user);
  if (input.id) {
    if (!isUuid(input.id)) throw new NotFoundError();
    const result = await getPool().query(
      `UPDATE bills
       SET name = $1, amount_cents = $2, due_day = $3, pay_url = $4, autopay = $5, paid_from = $6
       WHERE id = $7 AND user_id = $8`,
      [
        input.name,
        input.amountCents,
        input.dueDay,
        input.payUrl,
        input.autopay,
        input.paidFrom,
        input.id,
        user.id,
      ],
    );
    if ((result.rowCount ?? 0) === 0) throw new NotFoundError();
    return;
  }
  await getPool().query(
    `INSERT INTO bills (user_id, name, amount_cents, due_day, pay_url, autopay, paid_from, starts_on)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date)`,
    [user.id, input.name, input.amountCents, input.dueDay, input.payUrl, input.autopay, input.paidFrom, isoDate(todayInZone())],
  );
}

export async function deleteBill(user: User, id: string): Promise<void> {
  assertBudgetUser(user);
  if (!isUuid(id)) throw new NotFoundError();
  const result = await getPool().query(`DELETE FROM bills WHERE id = $1 AND user_id = $2`, [
    id,
    user.id,
  ]);
  if ((result.rowCount ?? 0) === 0) throw new NotFoundError();
}

export async function setBillPaid(
  user: User,
  billId: string,
  paid: boolean,
  year: number,
  month: number,
): Promise<void> {
  assertBudgetUser(user);
  if (!isUuid(billId)) throw new NotFoundError();
  const exists = await getPool().query<{ autopay: boolean }>(
    `SELECT autopay FROM bills WHERE id = $1 AND user_id = $2`,
    [billId, user.id],
  );
  const bill = exists.rows[0];
  if (!bill) throw new NotFoundError();
  if (paid) {
    await getPool().query(
      `DELETE FROM autopay_skips WHERE bill_id = $1 AND year = $2 AND month = $3`,
      [billId, year, month],
    );
    await getPool().query(
      `INSERT INTO payments (bill_id, year, month, paid_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (bill_id, year, month) DO NOTHING`,
      [billId, year, month],
    );
    return;
  }
  await getPool().query(
    `DELETE FROM payments WHERE bill_id = $1 AND year = $2 AND month = $3`,
    [billId, year, month],
  );
  if (bill.autopay) {
    await getPool().query(
      `INSERT INTO autopay_skips (bill_id, year, month) VALUES ($1, $2, $3)
       ON CONFLICT (bill_id, year, month) DO NOTHING`,
      [billId, year, month],
    );
  }
}
