"use client";

import { useActionState } from "react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ASSET_CATEGORIES, CASH_KINDS } from "@/lib/constants";
import type { ActionState } from "@/lib/errors";
import { saveItemAction } from "@/app/(app)/net-worth/actions";

const empty: ActionState = {};

export function ItemForm({
  kind,
  initial,
}: {
  kind: "assets" | "cash" | "debts";
  initial?: {
    id: string;
    name: string;
    amount: string;
    category?: string;
    notes?: string;
    accountKind?: string;
    apy?: string;
    locked?: boolean;
  };
}) {
  const [state, action, pending] = useActionState(saveItemAction, empty);
  const amountLabel =
    kind === "assets" ? "Current value" : kind === "debts" ? "Balance owed" : "Balance";
  return (
    <form action={action} className="mt-6 flex flex-col gap-4">
      <input type="hidden" name="kind" value={kind} />
      {initial ? <input type="hidden" name="id" value={initial.id} /> : null}
      <div className="flex flex-col gap-2">
        <Label htmlFor="name" className="text-base">
          Name
        </Label>
        <Input
          id="name"
          name="name"
          required
          autoComplete="off"
          defaultValue={initial?.name ?? ""}
          placeholder={kind === "cash" ? "Checking" : kind === "debts" ? "Truck loan" : "House"}
          className="text-base"
        />
      </div>
      {kind === "assets" ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor="category" className="text-base">
            Category
          </Label>
          <select
            id="category"
            name="category"
            defaultValue={initial?.category ?? "Real estate"}
            className="h-12 rounded-lg border border-input bg-card px-3 text-base"
          >
            {ASSET_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        <Label htmlFor="amount" className="text-base">
          {amountLabel}
        </Label>
        <Input
          id="amount"
          name="amount"
          inputMode="decimal"
          required
          defaultValue={initial?.amount ?? ""}
          placeholder="0"
          className="text-base"
        />
      </div>
      {kind === "cash" ? (
        <>
          <div className="flex flex-col gap-2">
            <Label htmlFor="accountKind" className="text-base">
              Type
            </Label>
            <select
              id="accountKind"
              name="accountKind"
              defaultValue={initial?.accountKind ?? ""}
              className="h-12 rounded-lg border border-input bg-card px-3 text-base"
            >
              <option value="">Not set</option>
              {CASH_KINDS.map((kindName) => (
                <option key={kindName} value={kindName}>
                  {kindName}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="apy" className="text-base">
              APY
            </Label>
            <Input
              id="apy"
              name="apy"
              inputMode="decimal"
              autoComplete="off"
              defaultValue={initial?.apy ?? ""}
              placeholder="6"
              className="text-base"
            />
          </div>
        </>
      ) : null}
      {kind === "assets" || kind === "cash" ? (
        <label className="flex items-start gap-3 text-base">
          <input
            type="checkbox"
            name="locked"
            defaultChecked={initial?.locked ?? false}
            className="mt-1 size-5 accent-primary"
          />
          <span>
            {kind === "cash"
              ? "Untouchable — keep this out of spendable cash."
              : "Locked / long-term — not spendable cash."}
          </span>
        </label>
      ) : null}
      {kind === "assets" || kind === "cash" || kind === "debts" ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor="notes" className="text-base">
            Notes
          </Label>
          <textarea
            id="notes"
            name="notes"
            rows={3}
            defaultValue={initial?.notes ?? ""}
            placeholder="Optional"
            className="rounded-lg border border-input bg-card px-3 py-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </div>
      ) : null}
      {state.error ? (
        <p role="alert" className="text-base text-destructive">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" className="h-14 text-base" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </Button>
      <Link
        href="/net-worth"
        className={buttonVariants({ variant: "outline", className: "h-12 text-base" })}
      >
        Cancel
      </Link>
    </form>
  );
}
