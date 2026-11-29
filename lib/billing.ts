import { addDays, addMonths, clampDay, ymdKey, type YMD } from "./dates";

export type Status = "paid" | "due_soon" | "overdue" | "upcoming";

export const STATUS_LABEL: Record<Status, string> = {
  paid: "Paid",
  due_soon: "Due soon",
  overdue: "Overdue",
  upcoming: "Upcoming",
};

const DUE_SOON_DAYS = 3;

export function billStatus(dueDay: number, paid: boolean, today: YMD): Status {
  if (paid) return "paid";
  const due = clampDay(today.year, today.month, dueDay);
  const dueKey = ymdKey(today.year, today.month, due);
  const todayKey = ymdKey(today.year, today.month, today.day);
  if (dueKey < todayKey) return "overdue";
  const soon = addDays(today, DUE_SOON_DAYS);
  if (dueKey <= ymdKey(soon.year, soon.month, soon.day)) return "due_soon";
  return "upcoming";
}

export function nextDueKey(dueDay: number, paid: boolean, today: YMD): number {
  if (!paid) {
    return ymdKey(today.year, today.month, clampDay(today.year, today.month, dueDay));
  }
  const next = addMonths(today.year, today.month, 1);
  return ymdKey(next.year, next.month, clampDay(next.year, next.month, dueDay));
}

export type BillLike = {
  name: string;
  dueDay: number;
  amountCents: number | null;
  paid: boolean;
};

export type PresentedBill<T> = T & { status: Status; sortKey: number };

export function presentBills<T extends BillLike>(
  bills: T[],
  today: YMD,
): PresentedBill<T>[] {
  return bills
    .map((bill) => ({
      ...bill,
      status: billStatus(bill.dueDay, bill.paid, today),
      sortKey: nextDueKey(bill.dueDay, bill.paid, today),
    }))
    .sort((a, b) => a.sortKey - b.sortKey || a.name.localeCompare(b.name));
}

export function summarize<T extends BillLike>(bills: PresentedBill<T>[]) {
  let due = 0;
  let paid = 0;
  let missing = 0;
  let next: PresentedBill<T> | null = null;
  for (const bill of bills) {
    if (bill.amountCents == null) missing += 1;
    else {
      due += bill.amountCents;
      if (bill.status === "paid") paid += bill.amountCents;
    }
    if (!next && bill.status !== "paid") next = bill;
  }
  return { due, paid, left: due - paid, missing, next };
}
