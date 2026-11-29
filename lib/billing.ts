import {
  addDays,
  addMonths,
  dueDateInMonth,
  parseISODate,
  ymdKey,
  type YMD,
} from "./dates";

export type Status = "paid" | "due_soon" | "overdue" | "upcoming";

export const STATUS_LABEL: Record<Status, string> = {
  paid: "Paid",
  due_soon: "Due soon",
  overdue: "Overdue",
  upcoming: "Upcoming",
};

const DUE_SOON_DAYS = 3;

export function cycleActive(
  year: number,
  month: number,
  dueDay: number,
  startsOn?: YMD | null,
): boolean {
  if (!startsOn) return true;
  const due = dueDateInMonth(year, month, dueDay);
  return ymdKey(due.year, due.month, due.day) >= ymdKey(startsOn.year, startsOn.month, startsOn.day);
}

export function nextDueDate(
  dueDay: number,
  paidThisMonth: boolean,
  today: YMD,
  startsOn?: YMD | null,
): YMD {
  const thisMonthActive = cycleActive(today.year, today.month, dueDay, startsOn);
  if (thisMonthActive && !paidThisMonth) {
    return dueDateInMonth(today.year, today.month, dueDay);
  }
  let year = today.year;
  let month = today.month;
  for (let i = 0; i < 24; i += 1) {
    const next = addMonths(year, month, 1);
    year = next.year;
    month = next.month;
    if (cycleActive(year, month, dueDay, startsOn)) {
      return dueDateInMonth(year, month, dueDay);
    }
  }
  return dueDateInMonth(today.year, today.month, dueDay);
}

export function billStatus(
  dueDay: number,
  paid: boolean,
  today: YMD,
  startsOn?: YMD | null,
): Status {
  const dueThisMonth = dueDateInMonth(today.year, today.month, dueDay);
  const active = cycleActive(today.year, today.month, dueDay, startsOn);
  if (!active) return "upcoming";
  if (paid) return "paid";
  const dueKey = ymdKey(dueThisMonth.year, dueThisMonth.month, dueThisMonth.day);
  const todayKey = ymdKey(today.year, today.month, today.day);
  if (dueKey < todayKey) return "overdue";
  const soon = addDays(today, DUE_SOON_DAYS);
  if (dueKey <= ymdKey(soon.year, soon.month, soon.day)) return "due_soon";
  return "upcoming";
}

export function nextDueKey(
  dueDay: number,
  paid: boolean,
  today: YMD,
  startsOn?: YMD | null,
): number {
  const due = nextDueDate(dueDay, paid, today, startsOn);
  return ymdKey(due.year, due.month, due.day);
}

export type BillLike = {
  name: string;
  dueDay: number;
  amountCents: number | null;
  paid: boolean;
  startsOn?: string | YMD | null;
};

export type PresentedBill<T> = T & { status: Status; sortKey: number; nextDue: YMD; dueThisCycle: boolean };

function startsOnOf(bill: BillLike): YMD | null {
  if (!bill.startsOn) return null;
  if (typeof bill.startsOn === "string") return parseISODate(bill.startsOn);
  return bill.startsOn;
}

export function presentBills<T extends BillLike>(
  bills: T[],
  today: YMD,
): PresentedBill<T>[] {
  return bills
    .map((bill) => {
      const startsOn = startsOnOf(bill);
      const dueThisCycle = cycleActive(today.year, today.month, bill.dueDay, startsOn);
      return {
        ...bill,
        status: billStatus(bill.dueDay, bill.paid, today, startsOn),
        sortKey: nextDueKey(bill.dueDay, bill.paid, today, startsOn),
        nextDue: nextDueDate(bill.dueDay, bill.paid, today, startsOn),
        dueThisCycle,
      };
    })
    .sort((a, b) => a.sortKey - b.sortKey || a.name.localeCompare(b.name));
}

export function summarize<T extends BillLike>(bills: PresentedBill<T>[]) {
  let due = 0;
  let paid = 0;
  let missing = 0;
  let next: PresentedBill<T> | null = null;
  for (const bill of bills) {
    if (bill.dueThisCycle) {
      if (bill.amountCents == null) missing += 1;
      else {
        due += bill.amountCents;
        if (bill.status === "paid") paid += bill.amountCents;
      }
    }
    if (!next && bill.status !== "paid") next = bill;
  }
  return { due, paid, left: due - paid, missing, next };
}
