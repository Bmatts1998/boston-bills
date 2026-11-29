import type pg from "pg";
import { canManageBudget, type User } from "./auth";
import { getPool, withTransaction } from "./db";
import { isoDate, todayInZone, type YMD } from "./dates";
import { NotFoundError } from "./errors";
import type { AssetCategory, CashKind } from "./constants";
import { isUuid } from "./validators";

export type Asset = {
  id: string;
  name: string;
  category: AssetCategory;
  valueCents: number;
  notes: string | null;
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
  totals: { assets: number; cash: number; liabilities: number; net: number };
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
  const assets = cents(totals.rows[0].assets);
  const cash = cents(totals.rows[0].cash);
  const liabilities = cents(totals.rows[0].liabilities);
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
    }>(
      `SELECT id, name, category, value_cents::text, notes
       FROM assets
       WHERE user_id = $1
       ORDER BY category, name`,
      [user.id],
    ),
    getPool().query<{
      id: string;
      name: string;
      balance_cents: string;
      account_kind: CashKind | null;
      apy_bps: number | null;
      notes: string | null;
    }>(
      `SELECT id, name, balance_cents::text, account_kind, apy_bps, notes
       FROM cash_accounts WHERE user_id = $1 ORDER BY name`,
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
  }));
  const cashRows: CashAccount[] = cash.rows.map((row) => ({
    id: row.id,
    name: row.name,
    balanceCents: cents(row.balance_cents),
    accountKind: row.account_kind,
    apyBps: row.apy_bps,
    notes: row.notes,
  }));
  const debtRows = debts.rows.map((row) => ({
    id: row.id,
    name: row.name,
    balanceCents: cents(row.balance_cents),
    notes: row.notes,
  }));
  const assetTotal = assetRows.reduce((sum, row) => sum + row.valueCents, 0);
  const cashTotal = cashRows.reduce((sum, row) => sum + row.balanceCents, 0);
  const debtTotal = debtRows.reduce((sum, row) => sum + row.balanceCents, 0);
  return {
    assets: assetRows,
    cash: cashRows,
    debts: debtRows,
    totals: {
      assets: assetTotal,
      cash: cashTotal,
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
  },
): Promise<void> {
  await mutate(user, async (client) => {
    if (input.id) {
      if (!isUuid(input.id)) throw new NotFoundError();
      const result = await client.query(
        `UPDATE assets
         SET name = $1, category = $2, value_cents = $3, notes = $4, updated_at = now()
         WHERE id = $5 AND user_id = $6`,
        [input.name, input.category, input.valueCents, input.notes, input.id, user.id],
      );
      if ((result.rowCount ?? 0) === 0) throw new NotFoundError();
      return;
    }
    await client.query(
      `INSERT INTO assets (user_id, name, category, value_cents, notes) VALUES ($1, $2, $3, $4, $5)`,
      [user.id, input.name, input.category, input.valueCents, input.notes],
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
  },
): Promise<void> {
  await mutate(user, async (client) => {
    if (input.id) {
      if (!isUuid(input.id)) throw new NotFoundError();
      const result = await client.query(
        `UPDATE cash_accounts
         SET name = $1, balance_cents = $2, account_kind = $3, apy_bps = $4, notes = $5, updated_at = now()
         WHERE id = $6 AND user_id = $7`,
        [input.name, input.balanceCents, input.accountKind, input.apyBps, input.notes, input.id, user.id],
      );
      if ((result.rowCount ?? 0) === 0) throw new NotFoundError();
      return;
    }
    await client.query(
      `INSERT INTO cash_accounts (user_id, name, balance_cents, account_kind, apy_bps, notes)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [user.id, input.name, input.balanceCents, input.accountKind, input.apyBps, input.notes],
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
  }>(
    `SELECT id, name, category, value_cents::text, notes FROM assets WHERE id = $1 AND user_id = $2`,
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
  }>(
    `SELECT id, name, balance_cents::text, account_kind, apy_bps, notes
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

export async function writeSnapshotFor(user: User, day: YMD): Promise<void> {
  assertBudgetUser(user);
  await withTransaction(async (client) => {
    await insertSnapshot(client, user.id, day);
  });
}
