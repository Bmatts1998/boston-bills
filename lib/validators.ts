import {
  ASSET_CATEGORIES,
  BUSINESS_SALE_TYPES,
  BUSINESS_UNIT_STATUSES,
  BUSINESS_UNIT_TYPES,
  CHARGE_CATEGORIES,
  INVITE_KINDS,
  type AssetCategory,
  type BusinessSaleType,
  type BusinessUnitStatus,
  type BusinessUnitType,
  type ChargeCategory,
  type InviteKind,
} from "./constants";
import { AppError } from "./errors";

export function parseDisplayName(input: string): string {
  const name = input.trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 40) {
    throw new AppError("Use a name up to 40 characters.");
  }
  if (!/^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} .'-]*$/u.test(name)) {
    throw new AppError("Use letters and numbers in the name.");
  }
  return name;
}

export function parsePassword(input: string): string {
  if (input.length < 10) throw new AppError("Use at least 10 characters.");
  if (input.length > 200) throw new AppError("That password is too long.");
  return input;
}

export function parseBillName(input: string): string {
  const name = input.trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 60) {
    throw new AppError("Give the bill a name up to 60 characters.");
  }
  if (/[\u0000-\u001F]/.test(name)) throw new AppError("That name won’t work.");
  return name;
}

export function parseItemName(input: string): string {
  const name = input.trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 60) {
    throw new AppError("Use a name up to 60 characters.");
  }
  if (/[\u0000-\u001F]/.test(name)) throw new AppError("That name won’t work.");
  return name;
}

export function parseChargeDescription(input: string): string {
  const name = input.trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 80) {
    throw new AppError("Use a description up to 80 characters.");
  }
  if (/[\u0000-\u001F]/.test(name)) throw new AppError("That description won’t work.");
  return name;
}

export function parseApy(input: string): number | null {
  const trimmed = input.trim().replace(/%/g, "");
  if (!trimmed) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    throw new AppError("Enter an APY like 6 or 6.25, or leave it blank.");
  }
  const [whole, fraction = ""] = trimmed.split(".");
  const bps = Number(whole) * 100 + Number(fraction.padEnd(2, "0").slice(0, 2));
  if (!Number.isSafeInteger(bps) || bps > 10_000) {
    throw new AppError("APY can’t be more than 100%.");
  }
  return bps;
}

export function parseInterestMilliBps(input: string): number | null {
  const trimmed = input.trim().replace(/%/g, "");
  if (!trimmed) return null;
  if (!/^\d+(\.\d{1,3})?$/.test(trimmed)) {
    throw new AppError("Enter an interest rate like 6.625, or leave it blank.");
  }
  const [whole, fraction = ""] = trimmed.split(".");
  const milli = Number(whole) * 1000 + Number(fraction.padEnd(3, "0").slice(0, 3));
  if (!Number.isSafeInteger(milli) || milli > 100_000) {
    throw new AppError("Interest can’t be more than 100%.");
  }
  return milli;
}

export function parseCashKind(input: string): "Checking" | "Savings" | "Cash" | "Money market" | null {
  const value = input.trim();
  if (!value) return null;
  if (value === "Checking" || value === "Savings" || value === "Cash" || value === "Money market") {
    return value;
  }
  throw new AppError("Choose Checking, Savings, Cash, or Money market.");
}

export function parsePaidFrom(input: string): string | null {
  const value = input.trim().replace(/\s+/g, " ");
  if (!value) return null;
  if (value.length > 80) throw new AppError("Keep the account name under 80 characters.");
  if (/[\u0000-\u001F]/.test(value)) throw new AppError("That account name won’t work.");
  return value;
}

export function parseNotes(input: string): string | null {
  const notes = input.trim();
  if (!notes) return null;
  if (notes.length > 500) throw new AppError("Keep notes under 500 characters.");
  return notes;
}

export function parseDueDay(input: string): number {
  if (!/^\d{1,2}$/.test(input.trim())) {
    throw new AppError("Choose a day of the month.");
  }
  const day = Number(input.trim());
  if (day < 1 || day > 31) throw new AppError("Choose a day from 1 to 31.");
  return day;
}

export function parseAmountToCents(input: string): number | null {
  const trimmed = input.trim().replace(/[$,\s]/g, "");
  if (!trimmed) return null;
  if (!/^\d+(\.\d{0,2})?$/.test(trimmed)) {
    throw new AppError("Enter a dollar amount like 115 or 115.50, or leave it blank.");
  }
  const [dollars, fraction = ""] = trimmed.split(".");
  const cents =
    Number(dollars) * 100 + Number(fraction.padEnd(2, "0").slice(0, 2));
  if (!Number.isSafeInteger(cents) || cents > 100_000_000_000_00) {
    throw new AppError("That amount is too large.");
  }
  return cents;
}

export function parseRequiredCents(input: string): number {
  const cents = parseAmountToCents(input);
  if (cents == null) throw new AppError("Enter an amount.");
  return cents;
}

export function parsePayUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (trimmed.length > 2000) throw new AppError("That link is too long.");
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new AppError("Enter a full link starting with https://");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new AppError("Pay link must start with https://");
  }
  if (url.username || url.password) {
    throw new AppError("Remove the username and password from the link.");
  }
  return url.toString();
}

export function safePayUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function parseCategory(input: string): AssetCategory {
  const match = ASSET_CATEGORIES.find((category) => category === input);
  if (!match) throw new AppError("Choose a category.");
  return match;
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}


export function parseEmail(input: string): string {
  const email = input.trim().toLowerCase();
  if (email.length < 3 || email.length > 254) {
    throw new AppError("Enter a valid email address.");
  }
  if (!/^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/i.test(email)) {
    throw new AppError("Enter a valid email address.");
  }
  return email;
}

export function parseInviteKind(input: string): InviteKind {
  const value = input.trim() as InviteKind;
  if (!INVITE_KINDS.includes(value)) {
    throw new AppError("Choose a viewer or family member invite.");
  }
  return value;
}

export function parseEmailCode(input: string): string {
  const code = input.trim();
  if (!/^\d{6}$/.test(code)) {
    throw new AppError("Enter the 6-digit code from your email.");
  }
  return code;
}

export function parseUnitType(input: string): BusinessUnitType {
  const match = BUSINESS_UNIT_TYPES.find((type) => type === input);
  if (!match) throw new AppError("Choose a type.");
  return match;
}

export function parseUnitStatus(input: string): BusinessUnitStatus {
  const match = BUSINESS_UNIT_STATUSES.find((status) => status === input);
  if (!match) throw new AppError("Choose a status.");
  return match;
}

export function parseSharePercent(input: string): number {
  const trimmed = input.trim().replace(/%/g, "");
  if (!trimmed) return 5000;
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(trimmed)) {
    throw new AppError("Enter a share like 50 or 50.5.");
  }
  const [whole, fraction = ""] = trimmed.split(".");
  const bps = Number(whole) * 100 + Number(fraction.padEnd(2, "0").slice(0, 2));
  if (!Number.isSafeInteger(bps) || bps > 10_000) {
    throw new AppError("The share can’t be more than 100%.");
  }
  return bps;
}

export function formatShareInput(bps: number): string {
  const whole = Math.floor(bps / 100);
  const fraction = bps % 100;
  if (fraction === 0) return String(whole);
  return `${whole}.${String(fraction).padStart(2, "0")}`.replace(/0$/, "");
}

export function parseSaleType(input: string): BusinessSaleType {
  const match = BUSINESS_SALE_TYPES.find((type) => type === input);
  if (!match) throw new AppError("Choose retail or wholesale.");
  return match;
}

export function parseOnDate(input: string, message = "Enter the date."): string {
  const value = input.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new AppError(message);
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new AppError("Enter a real date.");
  }
  if (year < 2000 || year > 3000) throw new AppError("Enter a date in range.");
  return value;
}

export function parseSoldOn(input: string): string {
  return parseOnDate(input, "Enter the date sold.");
}

export function parseChargeCategory(input: string): ChargeCategory {
  const match = CHARGE_CATEGORIES.find((type) => type === input);
  if (!match) throw new AppError("Choose personal or business.");
  return match;
}

export function parseCardName(input: string): string | null {
  const value = input.trim().replace(/\s+/g, " ");
  if (!value) return null;
  if (value.length > 60) throw new AppError("Keep the card name under 60 characters.");
  if (/[\u0000-\u001F]/.test(value)) throw new AppError("That card name won’t work.");
  return value;
}

export function parseOptionalYear(input: string): number | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (!/^\d{4}$/.test(trimmed)) throw new AppError("Enter a four-digit year, or leave it blank.");
  const year = Number(trimmed);
  if (year < 1900 || year > 3000) throw new AppError("Enter a year from 1900 to 3000.");
  return year;
}

export function parseMake(input: string): string {
  const name = input.trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 60) {
    throw new AppError("Enter the make, up to 60 characters.");
  }
  if (/[\u0000-\u001F]/.test(name)) throw new AppError("That make won’t work.");
  return name;
}

export function parseModel(input: string): string {
  const name = input.trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 80) {
    throw new AppError("Enter the model, up to 80 characters.");
  }
  if (/[\u0000-\u001F]/.test(name)) throw new AppError("That model won’t work.");
  return name;
}

export function parseOptionalCents(input: string): number | null {
  return parseAmountToCents(input);
}

export function parseChecked(input: FormDataEntryValue | null): boolean {
  if (input == null || input === "") return false;
  const value = String(input).toLowerCase();
  return value === "on" || value === "true" || value === "1" || value === "yes";
}
