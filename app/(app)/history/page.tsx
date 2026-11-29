import Link from "next/link";
import { canSeeBills } from "@/lib/auth";
import { cycleActive } from "@/lib/billing";
import { listBills } from "@/lib/bills";
import { requireUser } from "@/lib/current-user";
import {
  addMonths,
  formatMonth,
  formatPaid,
  monthParam,
  ordinal,
  parseISODate,
  parseMonthParam,
  todayInZone,
} from "@/lib/dates";
import { formatMoney } from "@/lib/money";

export const metadata = { title: "History" };

export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const user = await requireUser();
  if (!canSeeBills(user)) {
    return (
      <section className="pt-4">
        <h1 className="text-3xl font-semibold tracking-tight">History</h1>
        <p className="mt-4 text-lg">You don’t have access to these bills.</p>
      </section>
    );
  }

  const today = todayInZone();
  const { month: monthValue } = await searchParams;
  const selected = parseMonthParam(monthValue, today);
  const bills = (await listBills(user, selected.year, selected.month))
    .filter((bill) =>
      cycleActive(selected.year, selected.month, bill.dueDay, parseISODate(bill.startsOn)),
    )
    .sort((a, b) => a.dueDay - b.dueDay || a.name.localeCompare(b.name));
  const previous = addMonths(selected.year, selected.month, -1);
  const next = addMonths(selected.year, selected.month, 1);
  const atCurrent = selected.year === today.year && selected.month === today.month;

  return (
    <div className="flex flex-col gap-4 pt-2">
      <div className="flex items-center justify-between">
        <Link
          href={`/history?month=${monthParam(previous.year, previous.month)}`}
          aria-label="Previous month"
          className="inline-flex size-12 items-center justify-center rounded-full border border-border text-2xl"
        >
          ‹
        </Link>
        <h1 className="text-xl font-semibold">{formatMonth(selected.year, selected.month)}</h1>
        {atCurrent ? (
          <span
            aria-hidden
            className="inline-flex size-12 items-center justify-center rounded-full border border-border text-2xl text-muted-foreground"
          >
            ›
          </span>
        ) : (
          <Link
            href={`/history?month=${monthParam(next.year, next.month)}`}
            aria-label="Next month"
            className="inline-flex size-12 items-center justify-center rounded-full border border-border text-2xl"
          >
            ›
          </Link>
        )}
      </div>
      <p className="text-sm text-muted-foreground">When each bill was paid.</p>
      <div className="flex flex-col gap-3">
        {bills.length === 0 ? (
          <p className="text-base text-muted-foreground">No bills for this month.</p>
        ) : (
          bills.map((bill) => (
            <article
              key={bill.id}
              className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-4"
            >
              <div>
                <h2 className="text-lg font-semibold">{bill.name}</h2>
                <p className="text-sm text-muted-foreground">
                  Due the {ordinal(bill.dueDay)} · {formatMoney(bill.amountCents)}
                  {bill.autopay ? " · Autopay" : ""}
                  {bill.paidFrom ? ` · ${bill.paidFrom}` : ""}
                </p>
              </div>
              <p className="text-right text-base font-medium">
                {bill.paidAt ? `Paid ${formatPaid(bill.paidAt)}` : "Not paid"}
              </p>
            </article>
          ))
        )}
      </div>
    </div>
  );
}
