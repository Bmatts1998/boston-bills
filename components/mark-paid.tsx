"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { CREDIT_CARD_PAY_FROM, type PayFromAccount } from "@/lib/card-constants";
import type { ActionState } from "@/lib/errors";
import { togglePaidAction } from "@/app/(app)/actions";

const empty: ActionState = {};

const selectClass =
  "h-12 rounded-lg border border-input bg-card px-3 text-base";

export function MarkPaidButton({
  billId,
  paid,
  accounts,
  defaultPayFrom,
}: {
  billId: string;
  paid: boolean;
  accounts: PayFromAccount[];
  defaultPayFrom: string;
}) {
  const [state, action, pending] = useActionState(togglePaidAction, empty);
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="billId" value={billId} />
      <input type="hidden" name="intent" value={paid ? "undo" : "pay"} />
      {!paid ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor={`payFrom-${billId}`} className="text-sm">
            Pay from
          </Label>
          <select
            id={`payFrom-${billId}`}
            name="payFrom"
            required
            defaultValue={defaultPayFrom}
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
            <option value={CREDIT_CARD_PAY_FROM}>Credit card</option>
          </select>
        </div>
      ) : null}
      <Button
        type="submit"
        variant={paid ? "outline" : "secondary"}
        className="h-12 w-full text-base"
        disabled={pending}
      >
        {pending ? "Saving…" : paid ? "Undo paid" : "Mark paid"}
      </Button>
      {state.error ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
