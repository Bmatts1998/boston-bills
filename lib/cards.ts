import type pg from "pg";
import { canManageBudget, type User } from "./auth";
import { CREDIT_CARD_PAY_FROM, type PayFromAccount } from "./card-constants";
import type { ChargeCategory } from "./constants";
import { getPool, withTransaction } from "./db";
import { AppError, NotFoundError } from "./errors";
import { isoDate, todayInZone } from "./dates";
import { isUuid } from "./validators";

export { CREDIT_CARD_PAY_FROM, type PayFromAccount } from "./card-constants";

export type PayFrom =
  | { kind: "account"; accountId: string }
  | { kind: "credit_card"; category: ChargeCategory; cardName?: string | null };

export type CreditCharge = {
  id: string;
  chargedOn: string;
  description: string;
  amountCents: number;
  category: ChargeCategory;
  cardName: string | null;
  paidCents: number;
  unpaidCents: number;
  billId: string | null;
  payments: CreditPayment[];
};

export type CreditPayment = {
  id: string;
  paidOn: string;
  amountCents: number;
  accountId: string;
  accountName: string;
};

export type CardsData = {
  unpaid: CreditCharge[];
  paid: CreditCharge[];
  unpaidPersonalCents: number;
  unpaidBusinessCents: number;
  unpaidTotalCents: number;
  accounts: PayFromAccount[];
};

function cents(value: string | number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isSafeInteger(n)) throw new Error("Amount is out of range.");
  return n;
}

function assertBudgetUser(user: User): void {
  if (!canManageBudget(user)) throw new NotFoundError();
}

function isCreditCardLabel(label: string): boolean {
  const value = label.trim().toLowerCase();
  return (
    value === "credit card" ||
    value === "credit-card" ||
    value === "creditcard" ||
    value === "card" ||
    value === "cc"
  );
}

function labelKey(label: string): string {
  return label.trim().toLowerCase().replace(/\s+/g, "_");
}

export function categoryFromPaidFrom(paidFrom: string | null): ChargeCategory {
  if (paidFrom && /business/i.test(paidFrom)) return "business";
  return "personal";
}

export function matchPayFromAccount(
  accounts: PayFromAccount[],
  paidFrom: string | null,
): PayFromAccount | null {
  if (!paidFrom) return null;
  const key = labelKey(paidFrom);
  const name = paidFrom.trim().toLowerCase();
  return (
    accounts.find(
      (account) =>
        account.name.toLowerCase() === name ||
        account.accountKey === key ||
        (account.accountKey != null && account.accountKey.replace(/_/g, " ") === name),
    ) ?? null
  );
}

export function defaultPayFromValue(
  accounts: PayFromAccount[],
  paidFrom: string | null,
): string {
  if (paidFrom && isCreditCardLabel(paidFrom)) return CREDIT_CARD_PAY_FROM;
  const match = matchPayFromAccount(accounts, paidFrom);
  return match?.id ?? "";
}

export function resolvePayFrom(
  accounts: PayFromAccount[],
  explicit: string | null | undefined,
  paidFrom: string | null,
): PayFrom | null {
  const value = explicit?.trim() || "";
  if (value) {
    if (value === CREDIT_CARD_PAY_FROM) {
      return { kind: "credit_card", category: categoryFromPaidFrom(paidFrom) };
    }
    if (!isUuid(value) || !accounts.some((account) => account.id === value)) {
      throw new AppError("Choose an account, or credit card.");
    }
    return { kind: "account", accountId: value };
  }
  if (paidFrom && isCreditCardLabel(paidFrom)) {
    return { kind: "credit_card", category: categoryFromPaidFrom(paidFrom) };
  }
  const match = matchPayFromAccount(accounts, paidFrom);
  return match ? { kind: "account", accountId: match.id } : null;
}

export async function listPayFromAccounts(
  userId: string,
  client: pg.PoolClient | pg.Pool = getPool(),
): Promise<PayFromAccount[]> {
  const result = await client.query<{
    id: string;
    name: string;
    balance_cents: string;
    account_key: string | null;
    locked: boolean;
  }>(
    `SELECT id, name, balance_cents::text, account_key, locked
     FROM cash_accounts
     WHERE user_id = $1
     ORDER BY
       CASE account_key
         WHEN 'personal_checking' THEN 1
         WHEN 'business_checking' THEN 2
         WHEN 'business_money_market' THEN 3
         ELSE 4
       END,
       name`,
    [userId],
  );
  return result.rows.map((row) => ({
    id: row.id,
    name: row.name,
    balanceCents: cents(row.balance_cents),
    accountKey: row.account_key,
    locked: row.locked,
  }));
}

async function lockAccount(
  client: pg.PoolClient,
  userId: string,
  accountId: string,
): Promise<{ id: string; name: string; balanceCents: number }> {
  if (!isUuid(accountId)) throw new AppError("Choose an account, or credit card.");
  const result = await client.query<{ id: string; name: string; balance_cents: string }>(
    `SELECT id, name, balance_cents::text
     FROM cash_accounts
     WHERE id = $1 AND user_id = $2
     FOR UPDATE`,
    [accountId, userId],
  );
  const row = result.rows[0];
  if (!row) throw new AppError("Choose an account, or credit card.");
  return { id: row.id, name: row.name, balanceCents: cents(row.balance_cents) };
}

async function adjustCash(
  client: pg.PoolClient,
  accountId: string,
  deltaCents: number,
): Promise<void> {
  await client.query(
    `UPDATE cash_accounts SET balance_cents = balance_cents + $1, updated_at = now() WHERE id = $2`,
    [deltaCents, accountId],
  );
}

export async function unpaidCardDebtCents(
  client: pg.PoolClient | pg.Pool,
  userId: string,
): Promise<number> {
  const result = await client.query<{ unpaid: string }>(
    `SELECT COALESCE((
       SELECT SUM(c.amount_cents - COALESCE(p.paid, 0))
       FROM credit_charges c
       LEFT JOIN (
         SELECT charge_id, SUM(amount_cents) AS paid
         FROM credit_payments
         GROUP BY charge_id
       ) p ON p.charge_id = c.id
       WHERE c.user_id = $1
     ), 0)::text AS unpaid`,
    [userId],
  );
  return cents(result.rows[0]?.unpaid ?? "0");
}

export async function fundBillPayment(
  client: pg.PoolClient,
  userId: string,
  paymentId: string,
  input: {
    amountCents: number | null;
    billName: string;
    billId: string;
    year: number;
    month: number;
    paidFrom: string | null;
    payFrom?: string | null;
    chargedOn: string;
  },
): Promise<boolean> {
  const current = await client.query<{
    cash_account_id: string | null;
    credit_charge_id: string | null;
    funded_cents: string | null;
  }>(
    `SELECT cash_account_id, credit_charge_id, funded_cents::text
     FROM payments WHERE id = $1 FOR UPDATE`,
    [paymentId],
  );
  const row = current.rows[0];
  if (!row) return false;
  if (row.funded_cents != null || row.cash_account_id || row.credit_charge_id) return false;

  const accounts = await listPayFromAccounts(userId, client);
  const resolved = resolvePayFrom(accounts, input.payFrom, input.paidFrom);
  if (!resolved) return false;
  if (input.amountCents == null || input.amountCents <= 0) {
    if (input.payFrom) throw new AppError("Add an amount to this bill first.");
    return false;
  }
  const amount = input.amountCents;

  if (resolved.kind === "credit_card") {
    const charge = await client.query<{ id: string }>(
      `INSERT INTO credit_charges
         (user_id, charged_on, description, amount_cents, category, card_name, bill_id, bill_year, bill_month)
       VALUES ($1, $2::date, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id`,
      [
        userId,
        input.chargedOn,
        input.billName,
        amount,
        resolved.category,
        resolved.cardName ?? null,
        input.billId,
        input.year,
        input.month,
      ],
    );
    await client.query(
      `UPDATE payments SET credit_charge_id = $1, funded_cents = $2 WHERE id = $3`,
      [charge.rows[0].id, amount, paymentId],
    );
    return true;
  }

  const account = await lockAccount(client, userId, resolved.accountId);
  if (account.balanceCents < amount) {
    throw new AppError(`Not enough in ${account.name}.`);
  }
  await adjustCash(client, account.id, -amount);
  await client.query(
    `UPDATE payments SET cash_account_id = $1, funded_cents = $2 WHERE id = $3`,
    [account.id, amount, paymentId],
  );
  return true;
}

export async function unfundBillPayment(
  client: pg.PoolClient,
  userId: string,
  paymentId: string,
): Promise<boolean> {
  const current = await client.query<{
    cash_account_id: string | null;
    credit_charge_id: string | null;
    funded_cents: string | null;
  }>(
    `SELECT cash_account_id, credit_charge_id, funded_cents::text
     FROM payments WHERE id = $1 FOR UPDATE`,
    [paymentId],
  );
  const row = current.rows[0];
  if (!row) return false;
  if (row.funded_cents == null && !row.cash_account_id && !row.credit_charge_id) return false;

  if (row.credit_charge_id) {
    const pays = await client.query<{ cash_account_id: string; amount_cents: string }>(
      `SELECT cash_account_id, amount_cents::text FROM credit_payments WHERE charge_id = $1 FOR UPDATE`,
      [row.credit_charge_id],
    );
    for (const pay of pays.rows) {
      await adjustCash(client, pay.cash_account_id, cents(pay.amount_cents));
    }
    await client.query(`DELETE FROM credit_payments WHERE charge_id = $1`, [row.credit_charge_id]);
    await client.query(
      `UPDATE payments SET credit_charge_id = NULL WHERE credit_charge_id = $1`,
      [row.credit_charge_id],
    );
    await client.query(`DELETE FROM credit_charges WHERE id = $1 AND user_id = $2`, [
      row.credit_charge_id,
      userId,
    ]);
  }

  if (row.cash_account_id && row.funded_cents != null) {
    await adjustCash(client, row.cash_account_id, cents(row.funded_cents));
  }

  await client.query(
    `UPDATE payments SET cash_account_id = NULL, credit_charge_id = NULL, funded_cents = NULL WHERE id = $1`,
    [paymentId],
  );
  return true;
}

function mapCharge(
  row: {
    id: string;
    charged_on: string;
    description: string;
    amount_cents: string;
    category: ChargeCategory;
    card_name: string | null;
    bill_id: string | null;
    paid_cents: string;
  },
  payments: CreditPayment[],
): CreditCharge {
  const amountCents = cents(row.amount_cents);
  const paidCents = cents(row.paid_cents);
  return {
    id: row.id,
    chargedOn: row.charged_on.slice(0, 10),
    description: row.description,
    amountCents,
    category: row.category,
    cardName: row.card_name,
    paidCents,
    unpaidCents: amountCents - paidCents,
    billId: row.bill_id,
    payments,
  };
}

export async function loadCards(user: User): Promise<CardsData> {
  assertBudgetUser(user);
  const [chargeRows, paymentRows, accounts] = await Promise.all([
    getPool().query<{
      id: string;
      charged_on: string;
      description: string;
      amount_cents: string;
      category: ChargeCategory;
      card_name: string | null;
      bill_id: string | null;
      paid_cents: string;
    }>(
      `SELECT c.id, c.charged_on::text, c.description, c.amount_cents::text, c.category,
              c.card_name, c.bill_id,
              COALESCE((SELECT SUM(p.amount_cents) FROM credit_payments p WHERE p.charge_id = c.id), 0)::text
                AS paid_cents
       FROM credit_charges c
       WHERE c.user_id = $1
       ORDER BY c.charged_on DESC, c.created_at DESC`,
      [user.id],
    ),
    getPool().query<{
      id: string;
      charge_id: string;
      paid_on: string;
      amount_cents: string;
      cash_account_id: string;
      account_name: string;
    }>(
      `SELECT p.id, p.charge_id, p.paid_on::text, p.amount_cents::text, p.cash_account_id, a.name AS account_name
       FROM credit_payments p
       JOIN cash_accounts a ON a.id = p.cash_account_id
       WHERE p.user_id = $1
       ORDER BY p.paid_on DESC, p.created_at DESC`,
      [user.id],
    ),
    listPayFromAccounts(user.id),
  ]);

  const paymentsByCharge = new Map<string, CreditPayment[]>();
  for (const row of paymentRows.rows) {
    const list = paymentsByCharge.get(row.charge_id) ?? [];
    list.push({
      id: row.id,
      paidOn: row.paid_on.slice(0, 10),
      amountCents: cents(row.amount_cents),
      accountId: row.cash_account_id,
      accountName: row.account_name,
    });
    paymentsByCharge.set(row.charge_id, list);
  }

  const charges = chargeRows.rows.map((row) => mapCharge(row, paymentsByCharge.get(row.id) ?? []));
  const unpaid = charges.filter((charge) => charge.unpaidCents > 0);
  const paid = charges.filter((charge) => charge.unpaidCents <= 0);
  const unpaidPersonalCents = unpaid
    .filter((charge) => charge.category === "personal")
    .reduce((sum, charge) => sum + charge.unpaidCents, 0);
  const unpaidBusinessCents = unpaid
    .filter((charge) => charge.category === "business")
    .reduce((sum, charge) => sum + charge.unpaidCents, 0);
  return {
    unpaid,
    paid,
    unpaidPersonalCents,
    unpaidBusinessCents,
    unpaidTotalCents: unpaidPersonalCents + unpaidBusinessCents,
    accounts,
  };
}

export async function getCharge(user: User, id: string): Promise<CreditCharge> {
  const data = await loadCards(user);
  const charge = [...data.unpaid, ...data.paid].find((row) => row.id === id);
  if (!charge) throw new NotFoundError();
  return charge;
}

export async function saveCharge(
  user: User,
  input: {
    chargedOn: string;
    description: string;
    amountCents: number;
    category: ChargeCategory;
    cardName: string | null;
  },
): Promise<string> {
  assertBudgetUser(user);
  if (input.amountCents <= 0) throw new AppError("Enter an amount.");
  const { writeSnapshotFor } = await import("./networth");
  let id = "";
  await withTransaction(async (client) => {
    const result = await client.query<{ id: string }>(
      `INSERT INTO credit_charges
         (user_id, charged_on, description, amount_cents, category, card_name)
       VALUES ($1, $2::date, $3, $4, $5, $6)
       RETURNING id`,
      [user.id, input.chargedOn, input.description, input.amountCents, input.category, input.cardName],
    );
    id = result.rows[0].id;
    await writeSnapshotFor(user, todayInZone(), client);
  });
  return id;
}

export async function recordChargePayment(
  user: User,
  input: {
    chargeId: string;
    amountCents: number;
    paidOn: string;
    accountId: string;
  },
): Promise<void> {
  assertBudgetUser(user);
  if (!isUuid(input.chargeId)) throw new NotFoundError();
  if (input.amountCents <= 0) throw new AppError("Enter an amount.");
  const { writeSnapshotFor } = await import("./networth");
  await withTransaction(async (client) => {
    const charge = await client.query<{ amount_cents: string; paid_cents: string }>(
      `SELECT c.amount_cents::text,
              COALESCE((SELECT SUM(p.amount_cents) FROM credit_payments p WHERE p.charge_id = c.id), 0)::text
                AS paid_cents
       FROM credit_charges c
       WHERE c.id = $1 AND c.user_id = $2
       FOR UPDATE`,
      [input.chargeId, user.id],
    );
    const row = charge.rows[0];
    if (!row) throw new NotFoundError();
    const unpaid = cents(row.amount_cents) - cents(row.paid_cents);
    if (input.amountCents > unpaid) {
      throw new AppError("That payment is more than the unpaid balance.");
    }
    const account = await lockAccount(client, user.id, input.accountId);
    if (account.balanceCents < input.amountCents) {
      throw new AppError(`Not enough in ${account.name}.`);
    }
    await adjustCash(client, account.id, -input.amountCents);
    await client.query(
      `INSERT INTO credit_payments (charge_id, user_id, paid_on, amount_cents, cash_account_id)
       VALUES ($1, $2, $3::date, $4, $5)`,
      [input.chargeId, user.id, input.paidOn, input.amountCents, account.id],
    );
    await writeSnapshotFor(user, todayInZone(), client);
  });
}

export async function deleteCharge(user: User, id: string): Promise<void> {
  assertBudgetUser(user);
  if (!isUuid(id)) throw new NotFoundError();
  const { writeSnapshotFor } = await import("./networth");
  await withTransaction(async (client) => {
    const paid = await client.query<{ n: string }>(
      `SELECT COUNT(*)::text AS n FROM credit_payments WHERE charge_id = $1`,
      [id],
    );
    if (cents(paid.rows[0]?.n ?? "0") > 0) {
      throw new AppError("Undo the payments on this charge before removing it.");
    }
    const linked = await client.query(
      `SELECT 1 FROM payments WHERE credit_charge_id = $1 LIMIT 1`,
      [id],
    );
    if ((linked.rowCount ?? 0) > 0) {
      throw new AppError("Unmark the bill payment that created this charge first.");
    }
    const result = await client.query(`DELETE FROM credit_charges WHERE id = $1 AND user_id = $2`, [
      id,
      user.id,
    ]);
    if ((result.rowCount ?? 0) === 0) throw new NotFoundError();
    await writeSnapshotFor(user, todayInZone(), client);
  });
}

async function ownerUser(): Promise<User> {
  const result = await getPool().query<{ id: string; display_name: string }>(
    `SELECT id, display_name FROM users WHERE role = 'owner' LIMIT 1`,
  );
  const row = result.rows[0];
  if (!row) throw new Error("No owner account exists.");
  return {
    id: row.id,
    displayName: row.display_name,
    role: "owner",
    canViewBills: true,
    email: null,
    emailVerified: true,
  };
}

export async function addChargeForOwner(input: {
  chargedOn: string;
  description: string;
  amountCents: number;
  category: ChargeCategory;
  cardName: string | null;
}): Promise<string> {
  return saveCharge(await ownerUser(), input);
}

export async function recordChargePaymentForOwner(input: {
  chargeId: string;
  amountCents: number;
  paidOn: string;
  accountId?: string;
  accountKey?: string;
  accountName?: string;
}): Promise<void> {
  const user = await ownerUser();
  let accountId = input.accountId ?? "";
  if (!accountId) {
    const accounts = await listPayFromAccounts(user.id);
    const match =
      accounts.find((account) => account.accountKey && account.accountKey === input.accountKey) ??
      accounts.find(
        (account) =>
          input.accountName && account.name.toLowerCase() === input.accountName.toLowerCase(),
      );
    if (!match) throw new Error("Choose a cash account to pay from.");
    accountId = match.id;
  }
  await recordChargePayment(user, {
    chargeId: input.chargeId,
    amountCents: input.amountCents,
    paidOn: input.paidOn || isoDate(todayInZone()),
    accountId,
  });
}
