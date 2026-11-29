export const ASSET_CATEGORIES = [
  "Real estate",
  "Vehicles",
  "Boats",
  "RV-trailer inventory",
  "Equipment",
  "Investments",
  "Other",
] as const;

export type AssetCategory = (typeof ASSET_CATEGORIES)[number];

export type SeedBill = {
  name: string;
  dueDay: number;
  amountCents: number | null;
  payUrl: string | null;
  autopay: boolean;
  paidFrom: string | null;
};

export type SeedAsset = {
  name: string;
  category: AssetCategory;
  valueCents: number;
  notes: string | null;
};

export const CASH_KINDS = ["Checking", "Savings", "Cash"] as const;
export type CashKind = (typeof CASH_KINDS)[number];

export type SeedCash = {
  name: string;
  balanceCents: number;
  accountKind: CashKind | null;
  apyBps: number | null;
  notes: string | null;
};

export type SeedDebt = {
  name: string;
  balanceCents: number;
  notes: string | null;
};

export type SeedData = {
  bills: SeedBill[];
  assets: SeedAsset[];
  cash: SeedCash[];
  debts: SeedDebt[];
};

export const LOGIN_ATTEMPT_LIMIT = 8;
export const LOGIN_WINDOW_MINUTES = 15;
export const INVITE_DAYS = 7;

const ASSET_CATEGORY_SET = new Set<string>(ASSET_CATEGORIES);
const CASH_KIND_SET = new Set<string>(CASH_KINDS);

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`SEED_JSON: ${field} must be a non-empty string.`);
  }
  return value.trim();
}

function optionalString(value: unknown, field: string): string | null {
  if (value == null) return null;
  if (typeof value !== "string") {
    throw new Error(`SEED_JSON: ${field} must be a string or null.`);
  }
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function requiredInt(value: unknown, field: string, min: number, max?: number): number {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new Error(`SEED_JSON: ${field} must be an integer.`);
  }
  if (value < min || (max !== undefined && value > max)) {
    throw new Error(`SEED_JSON: ${field} is out of range.`);
  }
  return value;
}

function optionalInt(value: unknown, field: string, min: number, max?: number): number | null {
  if (value == null) return null;
  return requiredInt(value, field, min, max);
}

function requiredBool(value: unknown, field: string): boolean {
  if (typeof value !== "boolean") {
    throw new Error(`SEED_JSON: ${field} must be a boolean.`);
  }
  return value;
}

function asArray(value: unknown, field: string): unknown[] {
  if (value == null) return [];
  if (!Array.isArray(value)) {
    throw new Error(`SEED_JSON: ${field} must be an array.`);
  }
  return value;
}

function parseBill(value: unknown, index: number): SeedBill {
  if (!isObject(value)) throw new Error(`SEED_JSON: bills[${index}] must be an object.`);
  return {
    name: requiredString(value.name, `bills[${index}].name`),
    dueDay: requiredInt(value.dueDay, `bills[${index}].dueDay`, 1, 31),
    amountCents: optionalInt(value.amountCents, `bills[${index}].amountCents`, 0),
    payUrl: optionalString(value.payUrl, `bills[${index}].payUrl`),
    autopay: requiredBool(value.autopay, `bills[${index}].autopay`),
    paidFrom: optionalString(value.paidFrom, `bills[${index}].paidFrom`),
  };
}

function parseAsset(value: unknown, index: number): SeedAsset {
  if (!isObject(value)) throw new Error(`SEED_JSON: assets[${index}] must be an object.`);
  const category = requiredString(value.category, `assets[${index}].category`);
  if (!ASSET_CATEGORY_SET.has(category)) {
    throw new Error(`SEED_JSON: assets[${index}].category is not a known category.`);
  }
  return {
    name: requiredString(value.name, `assets[${index}].name`),
    category: category as AssetCategory,
    valueCents: requiredInt(value.valueCents, `assets[${index}].valueCents`, 0),
    notes: optionalString(value.notes, `assets[${index}].notes`),
  };
}

function parseCash(value: unknown, index: number): SeedCash {
  if (!isObject(value)) throw new Error(`SEED_JSON: cash[${index}] must be an object.`);
  const accountKind = optionalString(value.accountKind, `cash[${index}].accountKind`);
  if (accountKind && !CASH_KIND_SET.has(accountKind)) {
    throw new Error(`SEED_JSON: cash[${index}].accountKind is not a known type.`);
  }
  return {
    name: requiredString(value.name, `cash[${index}].name`),
    balanceCents: requiredInt(value.balanceCents, `cash[${index}].balanceCents`, 0),
    accountKind: (accountKind as CashKind | null) ?? null,
    apyBps: optionalInt(value.apyBps, `cash[${index}].apyBps`, 0, 10000),
    notes: optionalString(value.notes, `cash[${index}].notes`),
  };
}

function parseDebt(value: unknown, index: number): SeedDebt {
  if (!isObject(value)) throw new Error(`SEED_JSON: debts[${index}] must be an object.`);
  return {
    name: requiredString(value.name, `debts[${index}].name`),
    balanceCents: requiredInt(value.balanceCents, `debts[${index}].balanceCents`, 0),
    notes: optionalString(value.notes, `debts[${index}].notes`),
  };
}

export function emptySeed(): SeedData {
  return { bills: [], assets: [], cash: [], debts: [] };
}

/** Personal first-run data comes from SEED_JSON, never from source. */
export function loadSeedFromEnv(raw = process.env.SEED_JSON): SeedData {
  if (raw == null || raw.trim() === "") return emptySeed();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("SEED_JSON is not valid JSON.");
  }
  if (!isObject(parsed)) {
    throw new Error("SEED_JSON must be an object with bills, assets, cash, and debts arrays.");
  }
  return {
    bills: asArray(parsed.bills, "bills").map(parseBill),
    assets: asArray(parsed.assets, "assets").map(parseAsset),
    cash: asArray(parsed.cash, "cash").map(parseCash),
    debts: asArray(parsed.debts, "debts").map(parseDebt),
  };
}

export const EMAIL_CODE_MINUTES = 10;
export const EMAIL_CODE_ATTEMPTS = 5;
export const EMAIL_CODE_RESEND_SECONDS = 60;
export const TRUSTED_DEVICE_DAYS = 30;
export const PENDING_AUTH_MINUTES = 15;

export const INVITE_KINDS = ["viewer", "family"] as const;
export type InviteKind = (typeof INVITE_KINDS)[number];

