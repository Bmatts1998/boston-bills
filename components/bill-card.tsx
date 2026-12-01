import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { MarkPaidButton } from "@/components/mark-paid";
import type { PresentedBill } from "@/lib/billing";
import { STATUS_LABEL } from "@/lib/billing";
import type { PayFromAccount } from "@/lib/card-constants";
import type { BillRecord } from "@/lib/bills";
import { formatDueLabel, formatPaid, todayInZone } from "@/lib/dates";
import { formatInterestRate, formatMoney } from "@/lib/money";
import { safePayUrl } from "@/lib/validators";
import { cn } from "cn";

const pill: Record<string, string> = {
  paid: "bg-emerald-100 text-emerald-950",
  due_soon: "bg-amber-100 text-amber-950",
  overdue: "bg-red-100 text-red-950",
  upcoming: "bg-secondary text-secondary-foreground",
};

export function BillCard({
  bill,
  owner,
  accounts,
  defaultPayFrom,
}: {
  bill: PresentedBill<BillRecord & { paid: boolean }>;
  owner: boolean;
  accounts: PayFromAccount[];
  defaultPayFrom: string;
}) {
  const payUrl = safePayUrl(bill.payUrl);
  return (
    <article className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">{bill.name}</h2>
          <p className="mt-1 text-base text-muted-foreground">Due {formatDueLabel(bill.nextDue, todayInZone())}</p>
          {bill.paidAt && bill.fundedFrom ? (
            <p className="mt-1 text-sm text-muted-foreground">Paid from {bill.fundedFrom}</p>
          ) : bill.paidFrom ? (
            <p className="mt-1 text-sm text-muted-foreground">Paid from {bill.paidFrom}</p>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span
            className={cn(
              "rounded-full px-3 py-1 text-sm font-medium",
              pill[bill.status],
            )}
          >
            {STATUS_LABEL[bill.status]}
          </span>
          {bill.autopay ? (
            <span className="rounded-full bg-secondary px-3 py-1 text-sm font-medium text-secondary-foreground">
              Autopay
            </span>
          ) : null}
        </div>
      </div>
      <p className="mt-3 text-2xl font-semibold tabular-nums">{formatMoney(bill.amountCents)}</p>
      {bill.loanBalanceCents != null || bill.interestMilliBps != null ? (
        <p className="mt-1 text-sm text-muted-foreground">
          {bill.loanBalanceCents != null ? `Loan ${formatMoney(bill.loanBalanceCents)}` : "Loan"}
          {formatInterestRate(bill.interestMilliBps) ? ` · ${formatInterestRate(bill.interestMilliBps)}` : ""}
        </p>
      ) : null}
      {bill.paidAt ? (
        <p className="mt-1 text-sm text-muted-foreground">Paid {formatPaid(bill.paidAt)}</p>
      ) : null}
      <div className="mt-4 flex flex-col gap-2">
        {payUrl ? (
          <a
            href={payUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({ className: "h-14 w-full text-base" })}
          >
            Pay
          </a>
        ) : owner ? (
          <Link
            href={`/bills/${bill.id}`}
            className={buttonVariants({
              variant: "outline",
              className: "h-14 w-full text-base",
            })}
          >
            Add pay link
          </Link>
        ) : null}
        {owner ? (
          <MarkPaidButton
            billId={bill.id}
            paid={bill.status === "paid"}
            accounts={accounts}
            defaultPayFrom={defaultPayFrom}
          />
        ) : null}
        {owner ? (
          <Link href={`/bills/${bill.id}`} className="inline-flex h-12 items-center text-base font-medium text-primary">
            Edit
          </Link>
        ) : null}
      </div>
    </article>
  );
}
