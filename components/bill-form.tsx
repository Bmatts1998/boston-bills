"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { BillRecord } from "@/lib/bills";
import { ordinal } from "@/lib/dates";
import type { ActionState } from "@/lib/errors";
import { formatAmountInput, formatInterestInput } from "@/lib/money";
import { saveBillAction } from "@/app/(app)/actions";

const empty: ActionState = {};
const days = Array.from({ length: 31 }, (_, index) => index + 1);

export function BillForm({ bill }: { bill?: BillRecord }) {
  const [state, action, pending] = useActionState(saveBillAction, empty);
  return (
    <form action={action} className="mt-6 flex flex-col gap-4">
      {bill ? <input type="hidden" name="id" value={bill.id} /> : null}
      <div className="flex flex-col gap-2">
        <Label htmlFor="name" className="text-base">
          Name
        </Label>
        <Input
          id="name"
          name="name"
          required
          autoComplete="off"
          defaultValue={bill?.name ?? ""}
          placeholder="Electric"
          className="text-base"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="amount" className="text-base">
          Amount
        </Label>
        <Input
          id="amount"
          name="amount"
          inputMode="decimal"
          defaultValue={formatAmountInput(bill?.amountCents ?? null)}
          placeholder="Leave blank if you don’t know yet"
          className="text-base"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="loanBalance" className="text-base">
          Loan balance
        </Label>
        <Input
          id="loanBalance"
          name="loanBalance"
          inputMode="decimal"
          defaultValue={formatAmountInput(bill?.loanBalanceCents ?? null)}
          placeholder="Leave blank if this isn’t a loan"
          className="text-base"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="interestRate" className="text-base">
          Interest rate
        </Label>
        <Input
          id="interestRate"
          name="interestRate"
          inputMode="decimal"
          defaultValue={formatInterestInput(bill?.interestMilliBps ?? null)}
          placeholder="6.625"
          className="text-base"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="dueDay" className="text-base">
          Due day
        </Label>
        <select
          id="dueDay"
          name="dueDay"
          defaultValue={String(bill?.dueDay ?? 1)}
          className="h-12 rounded-lg border border-input bg-card px-3 text-base"
        >
          {days.map((day) => (
            <option key={day} value={day}>
              {ordinal(day)}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="payUrl" className="text-base">
          Pay link
        </Label>
        <Input
          id="payUrl"
          name="payUrl"
          type="url"
          inputMode="url"
          autoCapitalize="off"
          autoCorrect="off"
          defaultValue={bill?.payUrl ?? ""}
          placeholder="https://"
          className="text-base"
        />
      </div>
      <label className="flex min-h-12 items-center gap-3 text-base">
        <input
          type="checkbox"
          name="autopay"
          value="on"
          defaultChecked={bill?.autopay ?? false}
          className="size-5 accent-primary"
        />
        Autopay
      </label>
      <p className="-mt-2 text-sm text-muted-foreground">
        Withdrawn on the due day. You can still mark it paid, or undo that for this month.
      </p>
      <div className="flex flex-col gap-2">
        <Label htmlFor="paidFrom" className="text-base">
          Paid from
        </Label>
        <Input
          id="paidFrom"
          name="paidFrom"
          autoComplete="off"
          defaultValue={bill?.paidFrom ?? ""}
          placeholder="Checking"
          className="text-base"
        />
      </div>
      {state.error ? (
        <p role="alert" className="text-base text-destructive">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" className="h-14 text-base" disabled={pending}>
        {pending ? "Saving…" : "Save bill"}
      </Button>
      <Link
        href="/"
        className={buttonVariants({ variant: "outline", className: "h-12 text-base" })}
      >
        Cancel
      </Link>
    </form>
  );
}
