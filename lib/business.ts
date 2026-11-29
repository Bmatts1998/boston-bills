import type pg from "pg";
import type { User } from "./auth";
import { autoProfitCents, ownerShareCents, pooledShareCents, splitUnitName } from "./business-math";
import type { BusinessSaleType, BusinessUnitStatus, BusinessUnitType } from "./constants";
import { getPool, withTransaction } from "./db";
import { NotFoundError } from "./errors";
import { isUuid } from "./validators";

function assertOwner(user: User): void {
  if (user.role !== "owner") throw new NotFoundError();
}

function cents(value: string | number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isSafeInteger(n)) throw new Error("Amount is out of range.");
  return n;
}

type BusinessAccount = {
  id: string;
  name: string;
  balanceCents: number;
  accountKind: "Checking" | "Savings" | "Cash" | "Money market" | null;
  apyBps: number | null;
  notes: string | null;
  locked: boolean;
};

export type BusinessUnit = {
  id: string;
  name: string;
  unitType: BusinessUnitType;
  purchaseCents: number;
  expenseCents: number;
  costBasisCents: number;
  expectedSaleCents: number | null;
  shareBps: number;
  status: BusinessUnitStatus;
  source: string | null;
  externalId: string | null;
  notes: string | null;
  shareOfCostCents: number;
  shareOfExpectedSaleCents: number | null;
  shareOfExpectedProfitCents: number | null;
};

export type BusinessSale = {
  id: string;
  unitId: string | null;
  soldOn: string;
  year: number | null;
  make: string;
  model: string;
  purchaseCents: number;
  saleCents: number;
  saleType: BusinessSaleType;
  taxCents: number | null;
  profitCents: number;
  profitOverridden: boolean;
  notes: string | null;
};

export type SaleInput = {
  id?: string;
  unitId?: string | null;
  soldOn: string;
  year: number | null;
  make: string;
  model: string;
  purchaseCents: number;
  saleCents: number;
  saleType: BusinessSaleType;
  taxCents: number | null;
  profitCents?: number | null;
  notes?: string | null;
};

export type UnitInput = {
  id?: string;
  name: string;
  unitType: BusinessUnitType;
  purchaseCents: number;
  expenseCents: number;
  expectedSaleCents: number | null;
  shareBps: number;
  status: BusinessUnitStatus;
  notes?: string | null;
};

export type YearSaleTotals = {
  year: number;
  count: number;
  salesCents: number;
  profitCents: number;
  taxCents: number;
  wholesaleCount: number;
  wholesaleCents: number;
};

export type BusinessTotals = {
  inStockCount: number;
  purchaseCents: number;
  expenseCents: number;
  costBasisCents: number;
  shareOfCostCents: number;
  expectedSaleCents: number;
  shareOfExpectedSaleCents: number;
  expectedProfitCents: number;
  shareOfExpectedProfitCents: number;
};

export type BusinessData = {
  units: BusinessUnit[];
  inStock: BusinessUnit[];
  accounts: BusinessAccount[];
  sales: BusinessSale[];
  yearTotals: YearSaleTotals[];
  totals: BusinessTotals;
};

function presentUnit(row: {
  id: string;
  name: string;
  unit_type: BusinessUnitType;
  purchase_cents: string;
  expense_cents: string;
  expected_sale_cents: string | null;
  share_bps: number;
  status: BusinessUnitStatus;
  source: string | null;
  external_id: string | null;
  notes: string | null;
}): BusinessUnit {
  const purchaseCents = cents(row.purchase_cents);
  const expenseCents = cents(row.expense_cents);
  const costBasisCents = purchaseCents + expenseCents;
  const expectedSaleCents = row.expected_sale_cents == null ? null : cents(row.expected_sale_cents);
  const shareOfExpectedSaleCents =
    expectedSaleCents == null ? null : ownerShareCents(expectedSaleCents, row.share_bps);
  const shareOfExpectedProfitCents =
    expectedSaleCents == null ? null : ownerShareCents(expectedSaleCents - costBasisCents, row.share_bps);
  return {
    id: row.id,
    name: row.name,
    unitType: row.unit_type,
    purchaseCents,
    expenseCents,
    costBasisCents,
    expectedSaleCents,
    shareBps: row.share_bps,
    status: row.status,
    source: row.source,
    externalId: row.external_id,
    notes: row.notes,
    shareOfCostCents: ownerShareCents(costBasisCents, row.share_bps),
    shareOfExpectedSaleCents,
    shareOfExpectedProfitCents,
  };
}

export async function inStockBusinessShareCents(
  client: pg.PoolClient | pg.Pool,
  userId: string,
): Promise<number> {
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

function totalsFrom(units: BusinessUnit[]): BusinessTotals {
  const inStock = units.filter((unit) => unit.status === "in_stock");
  return {
    inStockCount: inStock.length,
    purchaseCents: inStock.reduce((sum, unit) => sum + unit.purchaseCents, 0),
    expenseCents: inStock.reduce((sum, unit) => sum + unit.expenseCents, 0),
    costBasisCents: inStock.reduce((sum, unit) => sum + unit.costBasisCents, 0),
    shareOfCostCents: pooledShareCents(
      inStock.map((unit) => ({ amountCents: unit.costBasisCents, shareBps: unit.shareBps })),
    ),
    expectedSaleCents: inStock.reduce((sum, unit) => sum + (unit.expectedSaleCents ?? 0), 0),
    shareOfExpectedSaleCents: pooledShareCents(
      inStock
        .filter((unit) => unit.expectedSaleCents != null)
        .map((unit) => ({ amountCents: unit.expectedSaleCents ?? 0, shareBps: unit.shareBps })),
    ),
    expectedProfitCents: inStock.reduce((sum, unit) => {
      if (unit.expectedSaleCents == null) return sum;
      return sum + (unit.expectedSaleCents - unit.costBasisCents);
    }, 0),
    shareOfExpectedProfitCents: pooledShareCents(
      inStock
        .filter((unit) => unit.expectedSaleCents != null)
        .map((unit) => ({
          amountCents: (unit.expectedSaleCents ?? 0) - unit.costBasisCents,
          shareBps: unit.shareBps,
        })),
    ),
  };
}

export async function loadBusiness(user: User): Promise<BusinessData> {
  assertOwner(user);
  const [units, accounts, sales, years] = await Promise.all([
    getPool().query<{
      id: string;
      name: string;
      unit_type: BusinessUnitType;
      purchase_cents: string;
      expense_cents: string;
      expected_sale_cents: string | null;
      share_bps: number;
      status: BusinessUnitStatus;
      source: string | null;
      external_id: string | null;
      notes: string | null;
    }>(
      `SELECT id, name, unit_type, purchase_cents::text, expense_cents::text, expected_sale_cents::text,
              share_bps, status, source, external_id, notes
       FROM business_units
       WHERE user_id = $1
       ORDER BY status ASC, name`,
      [user.id],
    ),
    getPool().query<{
      id: string;
      name: string;
      balance_cents: string;
      account_kind: BusinessAccount["accountKind"];
      apy_bps: number | null;
      notes: string | null;
      locked: boolean;
    }>(
      `SELECT id, name, balance_cents::text, account_kind, apy_bps, notes, locked
       FROM cash_accounts
       WHERE user_id = $1 AND show_in_business = true
       ORDER BY
         CASE account_key
           WHEN 'personal_checking' THEN 1
           WHEN 'business_checking' THEN 2
           WHEN 'business_money_market' THEN 3
           ELSE 4
         END,
         name`,
      [user.id],
    ),
    getPool().query<{
      id: string;
      unit_id: string | null;
      sold_on: string;
      year: number | null;
      make: string;
      model: string;
      purchase_cents: string;
      sale_cents: string;
      sale_type: BusinessSaleType;
      tax_cents: string | null;
      profit_cents: string;
      profit_overridden: boolean;
      notes: string | null;
    }>(
      `SELECT id, unit_id, sold_on::text, year, make, model, purchase_cents::text,
              sale_cents::text, sale_type, tax_cents::text, profit_cents::text,
              profit_overridden, notes
       FROM business_sales
       WHERE user_id = $1
       ORDER BY sold_on DESC, created_at DESC`,
      [user.id],
    ),
    getPool().query<{
      year: number;
      count: string;
      sales: string;
      profit: string;
      tax: string;
      wholesale_count: string;
      wholesale: string;
    }>(
      `SELECT EXTRACT(YEAR FROM sold_on)::int AS year,
              COUNT(*)::text AS count,
              COALESCE(SUM(sale_cents), 0)::text AS sales,
              COALESCE(SUM(profit_cents), 0)::text AS profit,
              COALESCE(SUM(CASE WHEN sale_type = 'retail' THEN COALESCE(tax_cents, 0) ELSE 0 END), 0)::text AS tax,
              COUNT(*) FILTER (WHERE sale_type = 'wholesale')::text AS wholesale_count,
              COALESCE(SUM(sale_cents) FILTER (WHERE sale_type = 'wholesale'), 0)::text AS wholesale
       FROM business_sales
       WHERE user_id = $1
       GROUP BY 1
       ORDER BY 1 DESC`,
      [user.id],
    ),
  ]);

  const unitRows = units.rows.map(presentUnit);
  return {
    units: unitRows,
    inStock: unitRows.filter((unit) => unit.status === "in_stock"),
    accounts: accounts.rows.map((row) => ({
      id: row.id,
      name: row.name,
      balanceCents: cents(row.balance_cents),
      accountKind: row.account_kind,
      apyBps: row.apy_bps,
      notes: row.notes,
      locked: row.locked,
    })),
    sales: sales.rows.map((row) => ({
      id: row.id,
      unitId: row.unit_id,
      soldOn: row.sold_on.slice(0, 10),
      year: row.year,
      make: row.make,
      model: row.model,
      purchaseCents: cents(row.purchase_cents),
      saleCents: cents(row.sale_cents),
      saleType: row.sale_type,
      taxCents: row.tax_cents == null ? null : cents(row.tax_cents),
      profitCents: cents(row.profit_cents),
      profitOverridden: row.profit_overridden,
      notes: row.notes,
    })),
    yearTotals: years.rows.map((row) => ({
      year: row.year,
      count: Number(row.count),
      salesCents: cents(row.sales),
      profitCents: cents(row.profit),
      taxCents: cents(row.tax),
      wholesaleCount: Number(row.wholesale_count),
      wholesaleCents: cents(row.wholesale),
    })),
    totals: totalsFrom(unitRows),
  };
}

export async function getUnit(user: User, id: string): Promise<BusinessUnit> {
  assertOwner(user);
  if (!isUuid(id)) throw new NotFoundError();
  const result = await getPool().query({
    text: `SELECT id, name, unit_type, purchase_cents::text, expense_cents::text, expected_sale_cents::text,
                  share_bps, status, source, external_id, notes
           FROM business_units WHERE id = $1 AND user_id = $2`,
    values: [id, user.id],
  });
  const row = result.rows[0] as
    | {
        id: string;
        name: string;
        unit_type: BusinessUnitType;
        purchase_cents: string;
        expense_cents: string;
        expected_sale_cents: string | null;
        share_bps: number;
        status: BusinessUnitStatus;
        source: string | null;
        external_id: string | null;
        notes: string | null;
      }
    | undefined;
  if (!row) throw new NotFoundError();
  return presentUnit(row);
}

export async function getSale(user: User, id: string): Promise<BusinessSale> {
  assertOwner(user);
  if (!isUuid(id)) throw new NotFoundError();
  const result = await getPool().query<{
    id: string;
    unit_id: string | null;
    sold_on: string;
    year: number | null;
    make: string;
    model: string;
    purchase_cents: string;
    sale_cents: string;
    sale_type: BusinessSaleType;
    tax_cents: string | null;
    profit_cents: string;
    profit_overridden: boolean;
    notes: string | null;
  }>(
    `SELECT id, unit_id, sold_on::text, year, make, model, purchase_cents::text,
            sale_cents::text, sale_type, tax_cents::text, profit_cents::text,
            profit_overridden, notes
     FROM business_sales WHERE id = $1 AND user_id = $2`,
    [id, user.id],
  );
  const row = result.rows[0];
  if (!row) throw new NotFoundError();
  return {
    id: row.id,
    unitId: row.unit_id,
    soldOn: row.sold_on.slice(0, 10),
    year: row.year,
    make: row.make,
    model: row.model,
    purchaseCents: cents(row.purchase_cents),
    saleCents: cents(row.sale_cents),
    saleType: row.sale_type,
    taxCents: row.tax_cents == null ? null : cents(row.tax_cents),
    profitCents: cents(row.profit_cents),
    profitOverridden: row.profit_overridden,
    notes: row.notes,
  };
}

function resolvedSale(input: SaleInput): { profitCents: number; profitOverridden: boolean; taxCents: number | null } {
  const auto = autoProfitCents(input.saleCents, input.purchaseCents);
  const overridden = input.profitCents != null && input.profitCents !== auto;
  const taxCents = input.saleType === "wholesale" ? null : input.taxCents;
  return {
    profitCents: input.profitCents ?? auto,
    profitOverridden: overridden,
    taxCents,
  };
}

async function insertSale(client: pg.PoolClient, userId: string, input: SaleInput): Promise<string> {
  const resolved = resolvedSale(input);
  const result = await client.query<{ id: string }>(
    `INSERT INTO business_sales
       (user_id, unit_id, sold_on, year, make, model, purchase_cents, sale_cents,
        sale_type, tax_cents, profit_cents, profit_overridden, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     RETURNING id`,
    [
      userId,
      input.unitId ?? null,
      input.soldOn,
      input.year,
      input.make,
      input.model,
      input.purchaseCents,
      input.saleCents,
      input.saleType,
      resolved.taxCents,
      resolved.profitCents,
      resolved.profitOverridden,
      input.notes ?? null,
    ],
  );
  return result.rows[0].id;
}

export async function saveUnit(
  user: User,
  input: UnitInput,
  sale?: SaleInput | null,
): Promise<{ unitId: string; saleId: string | null }> {
  assertOwner(user);
  return withTransaction(async (client) => {
    let unitId = input.id;
    if (unitId) {
      if (!isUuid(unitId)) throw new NotFoundError();
      const result = await client.query(
        `UPDATE business_units
         SET name = $1, unit_type = $2, purchase_cents = $3, expense_cents = $4, expected_sale_cents = $5,
             share_bps = $6, status = $7, notes = $8, updated_at = now()
         WHERE id = $9 AND user_id = $10`,
        [
          input.name,
          input.unitType,
          input.purchaseCents,
          input.expenseCents,
          input.expectedSaleCents,
          input.shareBps,
          input.status,
          input.notes ?? null,
          unitId,
          user.id,
        ],
      );
      if ((result.rowCount ?? 0) === 0) throw new NotFoundError();
    } else {
      const result = await client.query<{ id: string }>(
        `INSERT INTO business_units
           (user_id, name, unit_type, purchase_cents, expense_cents, expected_sale_cents, share_bps, status, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id`,
        [
          user.id,
          input.name,
          input.unitType,
          input.purchaseCents,
          input.expenseCents,
          input.expectedSaleCents,
          input.shareBps,
          input.status,
          input.notes ?? null,
        ],
      );
      unitId = result.rows[0].id;
    }

    let saleId: string | null = null;
    if (sale && input.status === "sold") {
      saleId = await insertSale(client, user.id, { ...sale, unitId });
    }
    const { writeSnapshotFor } = await import("./networth");
    await writeSnapshotFor(user, undefined, client);
    return { unitId, saleId };
  });
}

export async function deleteUnit(user: User, id: string): Promise<void> {
  assertOwner(user);
  if (!isUuid(id)) throw new NotFoundError();
  await withTransaction(async (client) => {
    const result = await client.query(`DELETE FROM business_units WHERE id = $1 AND user_id = $2`, [
      id,
      user.id,
    ]);
    if ((result.rowCount ?? 0) === 0) throw new NotFoundError();
    const { writeSnapshotFor } = await import("./networth");
    await writeSnapshotFor(user, undefined, client);
  });
}

export async function saveSale(user: User, input: SaleInput): Promise<string> {
  assertOwner(user);
  return withTransaction(async (client) => {
    const resolved = resolvedSale(input);
    if (input.unitId) {
      if (!isUuid(input.unitId)) throw new NotFoundError();
      const unit = await client.query(
        `SELECT 1 FROM business_units WHERE id = $1 AND user_id = $2`,
        [input.unitId, user.id],
      );
      if ((unit.rowCount ?? 0) === 0) throw new NotFoundError();
    }
    if (input.id) {
      if (!isUuid(input.id)) throw new NotFoundError();
      const result = await client.query(
        `UPDATE business_sales
         SET unit_id = $1, sold_on = $2, year = $3, make = $4, model = $5,
             purchase_cents = $6, sale_cents = $7, sale_type = $8, tax_cents = $9,
             profit_cents = $10, profit_overridden = $11, notes = $12, updated_at = now()
         WHERE id = $13 AND user_id = $14`,
        [
          input.unitId ?? null,
          input.soldOn,
          input.year,
          input.make,
          input.model,
          input.purchaseCents,
          input.saleCents,
          input.saleType,
          resolved.taxCents,
          resolved.profitCents,
          resolved.profitOverridden,
          input.notes ?? null,
          input.id,
          user.id,
        ],
      );
      if ((result.rowCount ?? 0) === 0) throw new NotFoundError();
      return input.id;
    }
    return insertSale(client, user.id, input);
  });
}

export async function deleteSale(user: User, id: string): Promise<void> {
  assertOwner(user);
  if (!isUuid(id)) throw new NotFoundError();
  const result = await getPool().query(
    `DELETE FROM business_sales WHERE id = $1 AND user_id = $2`,
    [id, user.id],
  );
  if ((result.rowCount ?? 0) === 0) throw new NotFoundError();
}

/** Simple path for Budget Boi or a script: insert a sale for the owner account. */
export async function addSaleForOwner(input: SaleInput): Promise<string> {
  const result = await getPool().query<{ id: string; display_name: string }>(
    `SELECT id, display_name FROM users WHERE role = 'owner' LIMIT 1`,
  );
  const row = result.rows[0];
  if (!row) throw new Error("No owner account exists.");
  const user: User = {
    id: row.id,
    displayName: row.display_name,
    role: "owner",
    canViewBills: true,
    email: null,
    emailVerified: true,
  };
  return saveSale(user, input);
}

export function salePrefillFromUnit(unit: BusinessUnit): Omit<SaleInput, "soldOn" | "saleType"> {
  const parts = splitUnitName(unit.name);
  return {
    unitId: unit.id,
    year: parts.year,
    make: parts.make,
    model: parts.model,
    purchaseCents: unit.costBasisCents,
    saleCents: unit.expectedSaleCents ?? 0,
    taxCents: null,
    profitCents: null,
  };
}
