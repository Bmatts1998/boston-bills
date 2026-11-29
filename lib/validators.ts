import { ASSET_CATEGORIES, INVITE_KINDS, type AssetCategory, type InviteKind } from "./constants";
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

export function parseCashKind(input: string): "Checking" | "Savings" | "Cash" | null {
  const value = input.trim();
  if (!value) return null;
  if (value === "Checking" || value === "Savings" || value === "Cash") return value;
  throw new AppError("Choose Checking, Savings, or Cash.");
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
