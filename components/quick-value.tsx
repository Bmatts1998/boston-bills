"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ActionState } from "@/lib/errors";
import { updateValueAction } from "@/app/(app)/net-worth/actions";

const empty: ActionState = {};

export function QuickValue({
  kind,
  id,
  amount,
  label,
}: {
  kind: "assets" | "cash" | "debts";
  id: string;
  amount: string;
  label: string;
}) {
  const [state, action, pending] = useActionState(updateValueAction, empty);
  return (
    <form action={action} className="mt-3 flex flex-col gap-2">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground">
            $
          </span>
          <Input
            key={amount}
            name="value"
            inputMode="decimal"
            aria-label={label}
            defaultValue={amount}
            className="pl-7 text-right text-base"
          />
        </div>
        <Button type="submit" className="h-12 px-4 text-base" disabled={pending}>
          {pending ? "…" : "Save"}
        </Button>
      </div>
      {state.error ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
