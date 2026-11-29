export type YMD = { year: number; month: number; day: number };

let cachedZone: string | null = null;

export function timeZone(): string {
  if (cachedZone) return cachedZone;
  const requested = process.env.APP_TIMEZONE || "America/New_York";
  try {
    Intl.DateTimeFormat("en-US", { timeZone: requested }).format(new Date());
    cachedZone = requested;
  } catch {
    cachedZone = "America/New_York";
  }
  return cachedZone;
}

export function todayInZone(now = new Date(), zone = timeZone()): YMD {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const read = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value);
  return { year: read("year"), month: read("month"), day: read("day") };
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function clampDay(year: number, month: number, dueDay: number): number {
  return Math.min(dueDay, daysInMonth(year, month));
}

export function ymdKey(year: number, month: number, day: number): number {
  return year * 10000 + month * 100 + day;
}

export function addDays(today: YMD, days: number): YMD {
  const date = new Date(Date.UTC(today.year, today.month - 1, today.day + days));
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

export function addMonths(
  year: number,
  month: number,
  delta: number,
): { year: number; month: number } {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

export function ordinal(day: number): string {
  const teen = day % 100;
  if (teen >= 11 && teen <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

export function formatMonth(year: number, month: number): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

export function monthParam(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function parseMonthParam(value: string | undefined, today: YMD): YMD {
  const current = { year: today.year, month: today.month, day: 1 };
  if (!value || !/^\d{4}-\d{2}$/.test(value)) return current;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5));
  if (month < 1 || month > 12 || year < 2000 || year > 2100) return current;
  if (year > today.year || (year === today.year && month > today.month)) {
    return current;
  }
  return { year, month, day: 1 };
}

export function formatPaid(iso: string, zone = timeZone()): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    month: "short",
    day: "numeric",
  }).format(new Date(iso));
}

export function formatWhen(value: Date | string, zone = timeZone()): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value));
}

export function formatISODate(isoDate: string): string {
  const [year, month, day] = isoDate.slice(0, 10).split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export function isoDate(ymd: YMD): string {
  return monthParam(ymd.year, ymd.month) + "-" + String(ymd.day).padStart(2, "0");
}

export function parseISODate(value: string | Date | null | undefined): YMD | null {
  if (!value) return null;
  const raw = typeof value === "string" ? value.slice(0, 10) : isoDate(todayInZone(value, "UTC"));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const year = Number(raw.slice(0, 4));
  const month = Number(raw.slice(5, 7));
  const day = Number(raw.slice(8, 10));
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

export function dueDateInMonth(year: number, month: number, dueDay: number): YMD {
  return { year, month, day: clampDay(year, month, dueDay) };
}

export function formatDueLabel(due: YMD, today: YMD): string {
  if (due.year === today.year && due.month === today.month) return `the ${ordinal(due.day)}`;
  return formatISODate(isoDate(due));
}
