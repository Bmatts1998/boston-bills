import type pg from "pg";
import { canManageBudget, type User } from "./auth";
import { getPool, withTransaction } from "./db";
import { isoDate, todayInZone, type YMD } from "./dates";
import { AppError, NotFoundError } from "./errors";
import { pooledShareCents } from "./business-math";
import type { AssetCategory, CashKind } from "./constants";
import { unpaidCardDebtCents } from "./cards";
import { isUuid } from "./validators";

export type Asset = {
  id: string;
  name: string;
  category: AssetCategory;
  valueCents: number;
  notes: string | null;
  locked: boolean;
};

export type NamedBalance = {
  id: string;
  name: string;
  balanceCents: number;
  notes: string | null;
};

export type CashAccount = NamedBalance & {
  accountKind: CashKind | null;
  apyBps: number | null;
  notes: string | null;
  locked: boolean;
};

export type Snapshot = {
  takenOn: string;
  assetsCents: number;
  cashCents: number;
  liabilitiesCents: number;
  netWorthCents: number;
};

export type NetWorthData = {
  assets: Asset[];
  cash: CashAccount[];
  debts: NamedBalance[];
  businessShareCents: number;
  cardDebtCents: number;
  totals: {
    assets: number;
    cash: number;
    spendableCash: number;
    setAside: number;
    liabilities: number;
    net: number;
  };
  snapshots: Snapshot[];
};

function assertBudgetUser(user: User): void {
  if (!canManageBudget(user)) throw new NotFoundError();
}

function cents(value: string | number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isSafeInteger(n)) throw new Error("Amount is out of range.");
  return n;
}

async function ownedBusinessShareCents(client: pg.PoolClient | pg.Pool, userId: string): Promise<number> {
  const result = await client.query<{ purchase_cents: string; expense_cents: string; share_bps: number }>(
    `SELECT purchase_cents::text, expense_cents::text, share_bps
     FROM business_units
     WHERE user_id = $1 AND status = 'in_stock'`,
    [userId],
  );
  return pooledShareCents(
    result.rows.map((row) => ({
      amountCents: cents(row.purchase_cents) + cents(row.expense_cents),
      shareBps: row.share_bps,
    })),
  );
}

async function insertSnapshot(client: pg.PoolClient, userId: string, day: YMD): Promise<void> {
  const totals = await client.query<{
    assets: string;
    cash: string;
    liabilities: string;
  }>(
    `SELECT
       COALESCE((SELECT SUM(value_cents) FROM assets WHERE user_id = $1), 0)::text AS assets,
       COALESCE((SELECT SUM(balance_cents) FROM cash_accounts WHERE user_id = $1), 0)::text AS cash,
       COALESCE((SELECT SUM(balance_cents) FROM liabilities WHERE user_id = $1), 0)::text AS liabilities`,
    [userId],
  );
  const assets = cents(totals.rows[0].assets) + await ownedBusinessShareCents(client, userId);
  const cash = cents(totals.rows[0].cash);
  const liabilities = cents(totals.rows[0].liabilities) + await unpaidCardDebtCents(client, userId);
  const net = assets + cash - liabilities;
  await client.query(
    `INSERT INTO net_worth_snapshots
       (user_id, taken_on, assets_cents, cash_cents, liabilities_cents, net_worth_cents)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (user_id, taken_on) DO UPDATE SET
       assets_cents = EXCLUDED.assets_cents,
       cash_cents = EXCLUDED.cash_cents,
       liabilities_cents = EXCLUDED.liabilities_cents,
       net_worth_cents = EXCLUDED.net_worth_cents,
       recorded_at = now()`,
    [userId, isoDate(day), assets, cash, liabilities, net],
  );
}

async function mutate(user: User, fn: (client: pg.PoolClient) => Promise<void>): Promise<void> {
  assertBudgetUser(user);
  const day = todayInZone();
  await withTransaction(async (client) => {
    await fn(client);
    await insertSnapshot(client, user.id, day);
  });
}

export async function loadNetWorth(user: User): Promise<NetWorthData> {
  assertBudgetUser(user);
  const [assets, cash, debts, snapshots] = await Promise.all([
    getPool().query<{
      id: string;
      name: string;
      category: AssetCategory;
      value_cents: string;
      notes: string | null;
      locked: boolean;
    }>(
      `SELECT id, name, category, value_cents::text, notes, locked
       FROM assets
       WHERE user_id = $1
       ORDER BY locked DESC, category, name`,
      [user.id],
    ),
    getPool().query<{
      id: string;
      name: string;
      balance_cents: string;
      account_kind: CashKind | null;
      apy_bps: number | null;
      notes: string | null;
      locked: boolean;
    }>(
      `SELECT id, name, balance_cents::text, account_kind, apy_bps, notes, locked
       FROM cash_accounts WHERE user_id = $1 ORDER BY locked DESC, name`,
      [user.id],
    ),
    getPool().query<{ id: string; name: string; balance_cents: string; notes: string | null }>(
      `SELECT id, name, balance_cents::text, notes FROM liabilities WHERE user_id = $1 ORDER BY name`,
      [user.id],
    ),
    getPool().query<{
      taken_on: string;
      assets_cents: string;
      cash_cents: string;
      liabilities_cents: string;
      net_worth_cents: string;
    }>(
      `SELECT taken_on::text, assets_cents::text, cash_cents::text,
              liabilities_cents::text, net_worth_cents::text
       FROM net_worth_snapshots
       WHERE user_id = $1
       ORDER BY taken_on`,
      [user.id],
    ),
  ]);

  const assetRows: Asset[] = assets.rows.map((row) => ({
    id: row.id,
    name: row.name,
    category: row.category,
    valueCents: cents(row.value_cents),
    notes: row.notes,
    locked: row.locked,
  }));
  const cashRows: CashAccount[] = cash.rows.map((row) => ({
    id: row.id,
    name: row.name,
    balanceCents: cents(row.balance_cents),
    accountKind: row.account_kind,
    apyBps: row.apy_bps,
    notes: row.notes,
    locked: row.locked,
  }));
  const debtRows = debts.rows.map((row) => ({
    id: row.id,
    name: row.name,
    balanceCents: cents(row.balance_cents),
    notes: row.notes,
  }));
  const listedAssets = assetRows.reduce((sum, row) => sum + row.valueCents, 0);
  const businessShareCents = await ownedBusinessShareCents(getPool(), user.id);
  const assetTotal = listedAssets + businessShareCents;
  const cashTotal = cashRows.reduce((sum, row) => sum + row.balanceCents, 0);
  const spendableCash = cashRows
    .filter((row) => !row.locked)
    .reduce((sum, row) => sum + row.balanceCents, 0);
  const setAside = cashTotal - spendableCash;
  const listedDebts = debtRows.reduce((sum, row) => sum + row.balanceCents, 0);
  const cardDebtCents = await unpaidCardDebtCents(getPool(), user.id);
  const debtTotal = listedDebts + cardDebtCents;
  return {
    assets: assetRows,
    cash: cashRows,
    debts: debtRows,
    businessShareCents,
    cardDebtCents,
    totals: {
      assets: assetTotal,
      cash: cashTotal,
      spendableCash,
      setAside,
      liabilities: debtTotal,
      net: assetTotal + cashTotal - debtTotal,
    },
    snapshots: snapshots.rows.map((row) => ({
      takenOn: row.taken_on.slice(0, 10),
      assetsCents: cents(row.assets_cents),
      cashCents: cents(row.cash_cents),
      liabilitiesCents: cents(row.liabilities_cents),
      netWorthCents: cents(row.net_worth_cents),
    })),
  };
}

export async function saveAsset(
  user: User,
  input: {
    id?: string;
    name: string;
    category: AssetCategory;
    valueCents: number;
    notes: string | null;
    locked?: boolean;
  },
): Promise<void> {
  const locked = input.locked === true;
  await mutate(user, async (client) => {
    if (input.id) {
      if (!isUuid(input.id)) throw new NotFoundError();
      const result = await client.query(
        `UPDATE assets
         SET name = $1, category = $2, value_cents = $3, notes = $4, locked = $5, updated_at = now()
         WHERE id = $6 AND user_id = $7`,
        [input.name, input.category, input.valueCents, input.notes, locked, input.id, user.id],
      );
      if ((result.rowCount ?? 0) === 0) throw new NotFoundError();
      return;
    }
    await client.query(
      `INSERT INTO assets (user_id, name, category, value_cents, notes, locked)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [user.id, input.name, input.category, input.valueCents, input.notes, locked],
    );
  });
}

export async function saveCash(
  user: User,
  input: {
    id?: string;
    name: string;
    balanceCents: number;
    accountKind: CashKind | null;
    apyBps: number | null;
    notes: string | null;
    locked?: boolean;
  },
): Promise<void> {
  const locked = input.locked === true;
  await mutate(user, async (client) => {
    if (input.id) {
      if (!isUuid(input.id)) throw new NotFoundError();
      const result = await client.query(
        `UPDATE cash_accounts
         SET name = $1, balance_cents = $2, account_kind = $3, apy_bps = $4, notes = $5,
             locked = $6, updated_at = now()
         WHERE id = $7 AND user_id = $8`,
        [input.name, input.balanceCents, input.accountKind, input.apyBps, input.notes, locked, input.id, user.id],
      );
      if ((result.rowCount ?? 0) === 0) throw new NotFoundError();
      return;
    }
    await client.query(
      `INSERT INTO cash_accounts (user_id, name, balance_cents, account_kind, apy_bps, notes, locked)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [user.id, input.name, input.balanceCents, input.accountKind, input.apyBps, input.notes, locked],
    );
  });
}

export async function saveDebt(
  user: User,
  input: { id?: string; name: string; balanceCents: number; notes: string | null },
): Promise<void> {
  await mutate(user, async (client) => {
    if (input.id) {
      if (!isUuid(input.id)) throw new NotFoundError();
      const result = await client.query(
        `UPDATE liabilities
         SET name = $1, balance_cents = $2, notes = $3, updated_at = now()
         WHERE id = $4 AND user_id = $5`,
        [input.name, input.balanceCents, input.notes, input.id, user.id],
      );
      if ((result.rowCount ?? 0) === 0) throw new NotFoundError();
      return;
    }
    await client.query(
      `INSERT INTO liabilities (user_id, name, balance_cents, notes) VALUES ($1, $2, $3, $4)`,
      [user.id, input.name, input.balanceCents, input.notes],
    );
  });
}

export async function updateAssetValue(
  user: User,
  id: string,
  valueCents: number,
): Promise<void> {
  await mutate(user, async (client) => {
    if (!isUuid(id)) throw new NotFoundError();
    const result = await client.query(
      `UPDATE assets SET value_cents = $1, updated_at = now() WHERE id = $2 AND user_id = $3`,
      [valueCents, id, user.id],
    );
    if ((result.rowCount ?? 0) === 0) throw new NotFoundError();
  });
}

export async function updateCashValue(
  user: User,
  id: string,
  balanceCents: number,
): Promise<void> {
  await mutate(user, async (client) => {
    if (!isUuid(id)) throw new NotFoundError();
    const result = await client.query(
      `UPDATE cash_accounts SET balance_cents = $1, updated_at = now() WHERE id = $2 AND user_id = $3`,
      [balanceCents, id, user.id],
    );
    if ((result.rowCount ?? 0) === 0) throw new NotFoundError();
  });
}

export async function updateDebtValue(
  user: User,
  id: string,
  balanceCents: number,
): Promise<void> {
  await mutate(user, async (client) => {
    if (!isUuid(id)) throw new NotFoundError();
    const result = await client.query(
      `UPDATE liabilities SET balance_cents = $1, updated_at = now() WHERE id = $2 AND user_id = $3`,
      [balanceCents, id, user.id],
    );
    if ((result.rowCount ?? 0) === 0) throw new NotFoundError();
  });
}

export async function deleteOwnedItem(
  user: User,
  kind: "assets" | "cash" | "debts",
  id: string,
): Promise<void> {
  const table =
    kind === "assets" ? "assets" : kind === "cash" ? "cash_accounts" : "liabilities";
  await mutate(user, async (client) => {
    if (!isUuid(id)) throw new NotFoundError();
    if (kind === "cash") {
      const used = await client.query(
        `SELECT 1 FROM payments WHERE cash_account_id = $1
         UNION ALL
         SELECT 1 FROM credit_payments WHERE cash_account_id = $1
         LIMIT 1`,
        [id],
      );
      if ((used.rowCount ?? 0) > 0) {
        throw new AppError("This account was used to pay a bill or card. Undo those payments first.");
      }
    }
    const result = await client.query(`DELETE FROM ${table} WHERE id = $1 AND user_id = $2`, [
      id,
      user.id,
    ]);
    if ((result.rowCount ?? 0) === 0) throw new NotFoundError();
  });
}

export async function getAsset(user: User, id: string): Promise<Asset> {
  assertBudgetUser(user);
  if (!isUuid(id)) throw new NotFoundError();
  const result = await getPool().query<{
    id: string;
    name: string;
    category: AssetCategory;
    value_cents: string;
    notes: string | null;
    locked: boolean;
  }>(
    `SELECT id, name, category, value_cents::text, notes, locked FROM assets WHERE id = $1 AND user_id = $2`,
    [id, user.id],
  );
  const row = result.rows[0];
  if (!row) throw new NotFoundError();
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    valueCents: cents(row.value_cents),
    notes: row.notes,
    locked: row.locked,
  };
}

export async function getCash(user: User, id: string): Promise<CashAccount> {
  assertBudgetUser(user);
  if (!isUuid(id)) throw new NotFoundError();
  const result = await getPool().query<{
    id: string;
    name: string;
    balance_cents: string;
    account_kind: CashKind | null;
    apy_bps: number | null;
    notes: string | null;
    locked: boolean;
  }>(
    `SELECT id, name, balance_cents::text, account_kind, apy_bps, notes, locked
     FROM cash_accounts WHERE id = $1 AND user_id = $2`,
    [id, user.id],
  );
  const row = result.rows[0];
  if (!row) throw new NotFoundError();
  return {
    id: row.id,
    name: row.name,
    balanceCents: cents(row.balance_cents),
    accountKind: row.account_kind,
    apyBps: row.apy_bps,
    notes: row.notes,
    locked: row.locked,
  };
}

export async function getDebt(user: User, id: string): Promise<NamedBalance> {
  assertBudgetUser(user);
  if (!isUuid(id)) throw new NotFoundError();
  const result = await getPool().query<{
    id: string;
    name: string;
    balance_cents: string;
    notes: string | null;
  }>(
    `SELECT id, name, balance_cents::text, notes FROM liabilities WHERE id = $1 AND user_id = $2`,
    [id, user.id],
  );
  const row = result.rows[0];
  if (!row) throw new NotFoundError();
  return {
    id: row.id,
    name: row.name,
    balanceCents: cents(row.balance_cents),
    notes: row.notes,
  };
}

export async function writeSnapshotFor(
  user: User,
  day?: YMD,
  client?: pg.PoolClient,
): Promise<void> {
  assertBudgetUser(user);
  const taken = day ?? todayInZone();
  if (client) {
    await insertSnapshot(client, user.id, taken);
    return;
  }
  await withTransaction(async (tx) => {
    await insertSnapshot(tx, user.id, taken);
  });
}

export async function writeSnapshotForUserId(
  userId: string,
  day?: YMD,
  client?: pg.PoolClient,
): Promise<void> {
  const taken = day ?? todayInZone();
  if (client) {
    await insertSnapshot(client, userId, taken);
    return;
  }
  await withTransaction(async (tx) => {
    await insertSnapshot(tx, userId, taken);
  });
}
