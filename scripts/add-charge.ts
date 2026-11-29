/**
 * Simple path for Budget Boi to add a credit card charge for the owner.
 * Usage: DATABASE_URL=... npx tsx scripts/add-charge.ts --date 2026-11-29 \
 *   --description "Fuel" --amount 40 --category personal --card "Visa"
 * Never commit personal values. Do not expose this as a public HTTP route.
 */
import { addChargeForOwner } from "../lib/cards.ts";
import { applySchema } from "../lib/db.ts";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return undefined;
  return process.argv[index + 1];
}

function dollarsToCents(value: string | undefined): number {
  if (value == null || value === "") throw new Error("Missing amount");
  const cents = Math.round(Number(value) * 100);
  if (!Number.isSafeInteger(cents) || cents <= 0) throw new Error(`Invalid amount: ${value}`);
  return cents;
}

const category = arg("category") === "business" ? "business" : "personal";
await applySchema();
const id = await addChargeForOwner({
  chargedOn: arg("date") ?? "",
  description: arg("description") ?? "",
  amountCents: dollarsToCents(arg("amount")),
  category,
  cardName: arg("card") ?? null,
});
console.log(id);
