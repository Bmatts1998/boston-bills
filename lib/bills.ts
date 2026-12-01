import { budgetScopeUserId, canManageBudget, type User } from "./auth";
import { fundBillPayment, unfundBillPayment } from "./cards";
import { getPool, withTransaction } from "./db";
import { cycleActive } from "./billing";
import { clampDay, isoDate, parseISODate, timeZone, todayInZone, type YMD } from "./dates";
import { AppError, NotFoundError } from "./errors";
import { isUuid } from "./validators";

export type BillRecord = {
  id: string;
  name: string;
  amountCents: number | null;
  dueDay: number;
  payUrl: string | null;
  autopay: boolean;
  paidFrom: string | null;
  fundedFrom: string | null;
  loanBalanceCents: number | null;
  interestMilliBps: number | null;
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
  funded_from: string | null;
  loan_balance_cents: string | null;
  interest_milli_bps: number | string | null;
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
    fundedFrom: row.funded_from,
    loanBalanceCents: row.loan_balance_cents == null ? null : Number(row.loan_balance_cents),
    interestMilliBps: row.interest_milli_bps == null ? null : Number(row.interest_milli_bps),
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
  const due = await getPool().query<{
    id: string;
    name: string;
    amount_cents: string | null;
    due_day: number;
    starts_on: string | Date | null;
    paid_from: string | null;
  }>(
    `SELECT id, name, amount_cents::text, due_day, starts_on, paid_from
     FROM bills WHERE autopay = true AND user_id = $1`,
    [userId],
  );
  for (const bill of due.rows) {
    const day = clampDay(year, month, bill.due_day);
    if (today.day < day) continue;
    if (!cycleActive(year, month, bill.due_day, parseISODate(bill.starts_on))) continue;
    const chargedOn = isoDate({ year, month, day });
    try {
      await withTransaction(async (client) => {
        const inserted = await client.query<{ id: string }>(
          `INSERT INTO payments (bill_id, year, month, paid_at)
           SELECT $1, $2, $3, (($4::date + time '12:00') AT TIME ZONE $5)
           WHERE NOT EXISTS (
             SELECT 1 FROM autopay_skips
             WHERE bill_id = $1 AND year = $2 AND month = $3
           )
           ON CONFLICT (bill_id, year, month) DO NOTHING
           RETURNING id`,
          [bill.id, year, month, chargedOn, timeZone()],
        );
        const paymentId = inserted.rows[0]?.id;
        if (!paymentId) return;
        const funded = await fundBillPayment(client, userId, paymentId, {
          amountCents: bill.amount_cents == null ? null : Number(bill.amount_cents),
          billName: bill.name,
          billId: bill.id,
          year,
          month,
          paidFrom: bill.paid_from,
          chargedOn,
        });
        if (funded) {
          const { writeSnapshotForUserId } = await import("./networth");
          await writeSnapshotForUserId(userId, today, client);
        }
      });
    } catch (error) {
      // Leave this bill unpaid if funding fails (for example, not enough in the account).
      // Don't fail the whole bills list.
      if (error instanceof AppError) continue;
      throw error;
    }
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
    `SELECT b.id, b.name, b.amount_cents, b.due_day, b.pay_url, b.autopay, b.paid_from,
            b.loan_balance_cents, b.interest_milli_bps, b.starts_on, p.paid_at,
            CASE
              WHEN p.cash_account_id IS NOT NULL THEN ca.name
              WHEN p.credit_charge_id IS NOT NULL THEN COALESCE(NULLIF(b.paid_from, ''), 'Credit card')
              ELSE NULL
            END AS funded_from
     FROM bills b
     LEFT JOIN payments p
       ON p.bill_id = b.id AND p.year = $1 AND p.month = $2
     LEFT JOIN cash_accounts ca
       ON ca.id = p.cash_account_id
     WHERE b.user_id = $3`,
    [year, month, ownerId],
  );
  return result.rows.map(toBill);
}

export async function getBill(user: User, id: string): Promise<BillRecord | null> {
  if (!isUuid(id)) return null;
  if (!canManageBudget(user)) return null;
  const result = await getPool().query<BillRow>(
    `SELECT id, name, amount_cents, due_day, pay_url, autopay, paid_from,
            loan_balance_cents, interest_milli_bps,
            NULL::text AS funded_from, NULL::timestamptz AS paid_at, starts_on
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
      loanBalanceCents?: number | null;
      interestMilliBps?: number | null;
    },
): Promise<void> {
  assertBudgetUser(user);
  const hasLoan = input.loanBalanceCents !== undefined || input.interestMilliBps !== undefined;
  const loanBalance = input.loanBalanceCents === undefined ? null : input.loanBalanceCents;
  const interest = input.interestMilliBps === undefined ? null : input.interestMilliBps;
  if (input.id) {
    if (!isUuid(input.id)) throw new NotFoundError();
    const result = hasLoan
      ? await getPool().query(
          `UPDATE bills
           SET name = $1, amount_cents = $2, due_day = $3, pay_url = $4, autopay = $5, paid_from = $6,
               loan_balance_cents = $9, interest_milli_bps = $10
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
            loanBalance,
            interest,
          ],
        )
      : await getPool().query(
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
    `INSERT INTO bills (user_id, name, amount_cents, due_day, pay_url, autopay, paid_from, starts_on, loan_balance_cents, interest_milli_bps)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date, $9, $10)`,
    [
      user.id,
      input.name,
      input.amountCents,
      input.dueDay,
      input.payUrl,
      input.autopay,
      input.paidFrom,
      isoDate(todayInZone()),
      hasLoan ? loanBalance : null,
      hasLoan ? interest : null,
    ],
  );
}

export async function deleteBill(user: User, id: string): Promise<void> {
  assertBudgetUser(user);
  if (!isUuid(id)) throw new NotFoundError();
  const { writeSnapshotFor } = await import("./networth");
  await withTransaction(async (client) => {
    const payments = await client.query<{ id: string }>(
      `SELECT p.id
       FROM payments p
       JOIN bills b ON b.id = p.bill_id
       WHERE b.id = $1 AND b.user_id = $2`,
      [id, user.id],
    );
    let moved = false;
    for (const payment of payments.rows) {
      if (await unfundBillPayment(client, user.id, payment.id)) moved = true;
    }
    const result = await client.query(`DELETE FROM bills WHERE id = $1 AND user_id = $2`, [
      id,
      user.id,
    ]);
    if ((result.rowCount ?? 0) === 0) throw new NotFoundError();
    if (moved) await writeSnapshotFor(user, todayInZone(), client);
  });
}

export async function setBillPaid(
  user: User,
  billId: string,
  paid: boolean,
  year: number,
  month: number,
  payFrom?: string | null,
): Promise<void> {
  assertBudgetUser(user);
  if (!isUuid(billId)) throw new NotFoundError();
  const { writeSnapshotFor } = await import("./networth");
  await withTransaction(async (client) => {
    const exists = await client.query<{
      autopay: boolean;
      name: string;
      amount_cents: string | null;
      paid_from: string | null;
    }>(
      `SELECT autopay, name, amount_cents::text, paid_from FROM bills WHERE id = $1 AND user_id = $2`,
      [billId, user.id],
    );
    const bill = exists.rows[0];
    if (!bill) throw new NotFoundError();
    const today = todayInZone();
    if (paid) {
      await client.query(
        `DELETE FROM autopay_skips WHERE bill_id = $1 AND year = $2 AND month = $3`,
        [billId, year, month],
      );
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO payments (bill_id, year, month, paid_at)
         VALUES ($1, $2, $3, now())
         ON CONFLICT (bill_id, year, month) DO NOTHING
         RETURNING id`,
        [billId, year, month],
      );
      const paymentId = inserted.rows[0]?.id;
      if (!paymentId) return;
      const funded = await fundBillPayment(client, user.id, paymentId, {
        amountCents: bill.amount_cents == null ? null : Number(bill.amount_cents),
        billName: bill.name,
        billId,
        year,
        month,
        paidFrom: bill.paid_from,
        payFrom,
        chargedOn: isoDate(today),
      });
      if (funded) await writeSnapshotFor(user, today, client);
      return;
    }
    const payment = await client.query<{ id: string }>(
      `SELECT id FROM payments WHERE bill_id = $1 AND year = $2 AND month = $3`,
      [billId, year, month],
    );
    let moved = false;
    if (payment.rows[0]) {
      moved = await unfundBillPayment(client, user.id, payment.rows[0].id);
    }
    await client.query(
      `DELETE FROM payments WHERE bill_id = $1 AND year = $2 AND month = $3`,
      [billId, year, month],
    );
    if (bill.autopay) {
      await client.query(
        `INSERT INTO autopay_skips (bill_id, year, month) VALUES ($1, $2, $3)
         ON CONFLICT (bill_id, year, month) DO NOTHING`,
        [billId, year, month],
      );
    }
    if (moved) await writeSnapshotFor(user, today, client);
  });
}
