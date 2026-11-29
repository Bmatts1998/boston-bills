"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { saveSaleAction } from "@/app/(app)/business/actions";
import { buttonVariants } from "@/components/ui/button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ActionState } from "@/lib/errors";

const empty: ActionState = {};

export function SaleForm({
  initial,
}: {
  initial?: {
    id?: string;
    unitId?: string;
    soldOn: string;
    year: string;
    make: string;
    model: string;
    purchase: string;
    sale: string;
    saleType: string;
    tax: string;
    profit: string;
    notes: string;
  };
}) {
  const [state, action, pending] = useActionState(saveSaleAction, empty);
  const [saleType, setSaleType] = useState(initial?.saleType ?? "retail");

  return (
    <form action={action} className="mt-6 flex flex-col gap-4">
      {initial?.id ? <input type="hidden" name="id" value={initial.id} /> : null}
      {initial?.unitId ? <input type="hidden" name="unitId" value={initial.unitId} /> : null}
      <div className="flex flex-col gap-2">
        <Label htmlFor="soldOn" className="text-base">
          Date sold
        </Label>
        <Input
          id="soldOn"
          name="soldOn"
          type="date"
          required
          defaultValue={initial?.soldOn ?? ""}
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
          defaultValue={initial?.year ?? ""}
          className="text-base"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="make" className="text-base">
          Make
        </Label>
        <Input id="make" name="make" required defaultValue={initial?.make ?? ""} className="text-base" />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="model" className="text-base">
          Model
        </Label>
        <Input id="model" name="model" required defaultValue={initial?.model ?? ""} className="text-base" />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="purchase" className="text-base">
          Purchase price
        </Label>
        <Input
          id="purchase"
          name="purchase"
          inputMode="decimal"
          required
          defaultValue={initial?.purchase ?? ""}
          className="text-base"
        />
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
          defaultValue={initial?.sale ?? ""}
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
          value={saleType}
          onChange={(event) => setSaleType(event.target.value)}
          className="h-12 rounded-lg border border-input bg-card px-3 text-base"
        >
          <option value="retail">Retail (sales tax collected)</option>
          <option value="wholesale">Wholesale to Andrew</option>
        </select>
      </div>
      {saleType === "retail" ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor="tax" className="text-base">
            Sales tax collected
          </Label>
          <Input
            id="tax"
            name="tax"
            inputMode="decimal"
            defaultValue={initial?.tax ?? ""}
            placeholder="0"
            className="text-base"
          />
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        <Label htmlFor="profit" className="text-base">
          Profit (leave blank to use sale minus purchase)
        </Label>
        <Input
          id="profit"
          name="profit"
          inputMode="decimal"
          defaultValue={initial?.profit ?? ""}
          className="text-base"
        />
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
