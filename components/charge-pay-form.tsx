"use client";

import { useActionState } from "react";
import { payChargeAction } from "@/app/(app)/cards/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { PayFromAccount } from "@/lib/card-constants";
import type { ActionState } from "@/lib/errors";
import { formatAmountInput } from "@/lib/money";

const empty: ActionState = {};
const selectClass = "h-12 rounded-lg border border-input bg-card px-3 text-base";

export function ChargePayForm({
  chargeId,
  unpaidCents,
  defaultDate,
  accounts,
}: {
  chargeId: string;
  unpaidCents: number;
  defaultDate: string;
  accounts: PayFromAccount[];
}) {
  const [state, action, pending] = useActionState(payChargeAction, empty);
  const defaultAccount =
    accounts.find((account) => account.accountKey === "personal_checking")?.id ??
    accounts.find((account) => !account.locked)?.id ??
    accounts[0]?.id ??
    "";
  return (
    <form action={action} className="mt-3 flex flex-col gap-3">
      <input type="hidden" name="chargeId" value={chargeId} />
      <div className="flex flex-col gap-2">
        <Label htmlFor={`amount-${chargeId}`} className="text-sm">
          Pay amount
        </Label>
        <Input
          id={`amount-${chargeId}`}
          name="amount"
          inputMode="decimal"
          required
          defaultValue={formatAmountInput(unpaidCents)}
          className="h-12 text-base"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`paidOn-${chargeId}`} className="text-sm">
          Date
        </Label>
        <Input
          id={`paidOn-${chargeId}`}
          name="paidOn"
          type="date"
          required
          defaultValue={defaultDate}
          className="h-12 text-base"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`accountId-${chargeId}`} className="text-sm">
          Pay from
        </Label>
        <select
          id={`accountId-${chargeId}`}
          name="accountId"
          required
          defaultValue={defaultAccount}
          className={selectClass}
        >
          <option value="" disabled>
            Choose an account
          </option>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </select>
      </div>
      {state.error ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" className="h-12 text-base" disabled={pending || accounts.length === 0}>
        {pending ? "Saving…" : "Record payment"}
      </Button>
    </form>
  );
}
