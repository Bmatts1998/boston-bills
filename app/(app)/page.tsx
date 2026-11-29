import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { BillCard } from "@/components/bill-card";
import { canManageBudget, canSeeBills, ownerName } from "@/lib/auth";
import { presentBills, summarize } from "@/lib/billing";
import { listBills } from "@/lib/bills";
import { defaultPayFromValue, listPayFromAccounts } from "@/lib/cards";
import { requireUser } from "@/lib/current-user";
import { formatDueLabel, formatMonth, todayInZone } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

export default async function HomePage() {
  const user = await requireUser();
  if (!canSeeBills(user)) {
    const name = await ownerName();
    return (
      <section className="pt-4">
        <h1 className="text-3xl font-semibold tracking-tight">Bills</h1>
        <p className="mt-4 text-lg leading-snug">You don’t have access yet.</p>
        <p className="mt-2 text-base text-muted-foreground">
          When {name} allows it, you can view bills here. You won’t be able to change them.
        </p>
      </section>
    );
  }

  const today = todayInZone();
  const records = await listBills(user, today.year, today.month);
  const accounts = canManageBudget(user) ? await listPayFromAccounts(user.id) : [];
  const bills = presentBills(
    records.map((bill) => ({ ...bill, paid: bill.paidAt != null })),
    today,
  );
  const summary = summarize(bills);
  const canEdit = canManageBudget(user);

  return (
    <div className="flex flex-col gap-4 pt-2">
      <header>
        <p className="text-sm text-muted-foreground">{formatMonth(today.year, today.month)}</p>
        <h1 className="text-3xl font-semibold tracking-tight">Bills</h1>
      </header>

      {bills.length === 0 ? (
        <p className="text-lg text-muted-foreground">No bills yet.</p>
      ) : (
        <section className="rounded-2xl bg-primary px-4 py-5 text-primary-foreground">
          <p className="text-4xl font-semibold tracking-tight tabular-nums">
            {formatMoney(summary.left)} left
          </p>
          <p className="mt-2 text-base">
            Due {formatMoney(summary.due)} · Paid {formatMoney(summary.paid)}
          </p>
          <p className="mt-3 text-base">
            Next ·{" "}
            {summary.next
              ? `${summary.next.name}, ${formatDueLabel(summary.next.nextDue, today)}${
                  summary.next.status === "overdue" ? ", overdue" : ""
                }`
              : "All caught up"}
          </p>
        </section>
      )}

      {summary.missing > 0 ? (
        <p className="text-sm text-muted-foreground">
          {summary.missing === 1
            ? "1 bill has no amount, so it isn’t in the total."
            : `${summary.missing} bills have no amount, so they aren’t in the total.`}
        </p>
      ) : null}

      {!canEdit ? (
        <p className="rounded-xl bg-secondary px-3 py-2 text-sm">View only</p>
      ) : null}

      <div className="flex gap-3">
        {canEdit ? (
          <Link
            href="/bills/new"
            className={buttonVariants({ className: "h-12 flex-1 text-base" })}
          >
            Add bill
          </Link>
        ) : null}
        <Link
          href="/history"
          className={buttonVariants({
            variant: "outline",
            className: "h-12 flex-1 text-base",
          })}
        >
          History
        </Link>
      </div>

      <div className="flex flex-col gap-3">
        {bills.map((bill) => (
          <BillCard
            key={bill.id}
            bill={bill}
            owner={canEdit}
            accounts={accounts}
            defaultPayFrom={defaultPayFromValue(accounts, bill.paidFrom)}
          />
        ))}
      </div>
    </div>
  );
}
