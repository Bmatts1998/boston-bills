"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { saveUnitAction } from "@/app/(app)/business/actions";
import { buttonVariants } from "@/components/ui/button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { splitUnitName } from "@/lib/business-math";
import { BUSINESS_UNIT_TYPES } from "@/lib/constants";
import type { ActionState } from "@/lib/errors";

const empty: ActionState = {};

export function UnitForm({
  initial,
  defaultSoldOn,
}: {
  initial?: {
    id: string;
    name: string;
    unitType: string;
    purchase: string;
    expenses: string;
    expectedSale: string;
    share: string;
    status: string;
    notes: string;
  };
  defaultSoldOn: string;
}) {
  const [state, action, pending] = useActionState(saveUnitAction, empty);
  const [status, setStatus] = useState(initial?.status ?? "in_stock");
  const [createSale, setCreateSale] = useState(true);
  const parts = splitUnitName(initial?.name ?? "");
  const wasInStock = (initial?.status ?? "in_stock") === "in_stock";
  const offerSale = Boolean(initial) && wasInStock && status === "sold";

  return (
    <form action={action} className="mt-6 flex flex-col gap-4">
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
          placeholder="2020 Travel trailer"
          className="text-base"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="unitType" className="text-base">
          Type
        </Label>
        <select
          id="unitType"
          name="unitType"
          defaultValue={initial?.unitType ?? "Travel trailer"}
          className="h-12 rounded-lg border border-input bg-card px-3 text-base"
        >
          {BUSINESS_UNIT_TYPES.map((type) => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="purchase" className="text-base">
          Purchase cost
        </Label>
        <Input
          id="purchase"
          name="purchase"
          inputMode="decimal"
          required
          defaultValue={initial?.purchase ?? ""}
          placeholder="0"
          className="text-base"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="expenses" className="text-base">
          Expenses
        </Label>
        <Input
          id="expenses"
          name="expenses"
          inputMode="decimal"
          defaultValue={initial?.expenses ?? ""}
          placeholder="0"
          className="text-base"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="expectedSale" className="text-base">
          Expected sale price
        </Label>
        <Input
          id="expectedSale"
          name="expectedSale"
          inputMode="decimal"
          defaultValue={initial?.expectedSale ?? ""}
          placeholder="0"
          className="text-base"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="share" className="text-base">
          Your ownership share (%)
        </Label>
        <Input
          id="share"
          name="share"
          inputMode="decimal"
          defaultValue={initial?.share ?? "50"}
          placeholder="50"
          className="text-base"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="status" className="text-base">
          Status
        </Label>
        <select
          id="status"
          name="status"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="h-12 rounded-lg border border-input bg-card px-3 text-base"
        >
          <option value="in_stock">In stock</option>
          <option value="sold">Sold</option>
        </select>
      </div>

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

      {offerSale ? (
        <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4">
          <label className="flex items-start gap-3 text-base">
            <input
              type="checkbox"
              name="createSale"
              checked={createSale}
              onChange={(event) => setCreateSale(event.target.checked)}
              className="mt-1 size-5 accent-primary"
            />
            <span>Create a sales log entry from this unit and drop it out of in-stock assets.</span>
          </label>
          {createSale ? (
            <>
              <div className="flex flex-col gap-2">
                <Label htmlFor="soldOn" className="text-base">
                  Date sold
                </Label>
                <Input
                  id="soldOn"
                  name="soldOn"
                  type="date"
                  required
                  defaultValue={defaultSoldOn}
                  className="text-base"
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="year" className="text-base">
                  Year
                </Label>
                <Input
                  id="year"
                  name="year"
                  inputMode="numeric"
                  defaultValue={parts.year ? String(parts.year) : ""}
                  className="text-base"
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="make" className="text-base">
                  Make
                </Label>
                <Input id="make" name="make" required defaultValue={parts.make} className="text-base" />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="model" className="text-base">
                  Model
                </Label>
                <Input id="model" name="model" required defaultValue={parts.model} className="text-base" />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="sale" className="text-base">
                  Sale price
                </Label>
                <Input
                  id="sale"
                  name="sale"
                  inputMode="decimal"
                  required
                  defaultValue={initial?.expectedSale ?? ""}
                  className="text-base"
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="saleType" className="text-base">
                  Sale type
                </Label>
                <select
                  id="saleType"
                  name="saleType"
                  defaultValue="retail"
                  className="h-12 rounded-lg border border-input bg-card px-3 text-base"
                >
                  <option value="retail">Retail (sales tax collected)</option>
                  <option value="wholesale">Wholesale to Andrew</option>
                </select>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="tax" className="text-base">
                  Sales tax collected
                </Label>
                <Input id="tax" name="tax" inputMode="decimal" placeholder="Retail only" className="text-base" />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="profit" className="text-base">
                  Profit (leave blank to use sale minus purchase)
                </Label>
                <Input id="profit" name="profit" inputMode="decimal" className="text-base" />
              </div>
            </>
          ) : null}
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
      <Link href="/business" className={buttonVariants({ variant: "outline", className: "h-12 text-base" })}>
        Cancel
      </Link>
    </form>
  );
}

