"use client";

import { useActionState } from "react";
import Link from "next/link";
import { saveChargeAction } from "@/app/(app)/cards/actions";
import { buttonVariants } from "@/components/ui/button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ActionState } from "@/lib/errors";

const empty: ActionState = {};
const selectClass = "h-12 rounded-lg border border-input bg-card px-3 text-base";

export function ChargeForm({ defaultDate }: { defaultDate: string }) {
  const [state, action, pending] = useActionState(saveChargeAction, empty);
  return (
    <form action={action} className="mt-6 flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="chargedOn" className="text-base">
          Date
        </Label>
        <Input id="chargedOn" name="chargedOn" type="date" defaultValue={defaultDate} required className="h-12 text-base" />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="description" className="text-base">
          Description
        </Label>
        <Input id="description" name="description" required maxLength={80} className="h-12 text-base" />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="amount" className="text-base">
          Amount
        </Label>
        <Input id="amount" name="amount" inputMode="decimal" required className="h-12 text-base" />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="category" className="text-base">
          Category
        </Label>
        <select id="category" name="category" defaultValue="personal" className={selectClass}>
          <option value="personal">Personal</option>
          <option value="business">Business</option>
        </select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="cardName" className="text-base">
          Card name (optional)
        </Label>
        <Input id="cardName" name="cardName" maxLength={60} className="h-12 text-base" />
      </div>
      {state.error ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" className="h-12 text-base" disabled={pending}>
        {pending ? "Saving…" : "Add charge"}
      </Button>
      <Link href="/cards" className={buttonVariants({ variant: "outline", className: "h-12 text-base" })}>
        Cancel
      </Link>
    </form>
  );
}
