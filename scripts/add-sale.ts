/**
 * Simple path for Budget Boi to add a sale for the owner.
 * Usage: DATABASE_URL=... npx tsx scripts/add-sale.ts --sold-on 2026-11-01 \
 *   --year 2021 --make Demo --model Trailer --purchase 10000 \
 *   --sale 16000 --type retail --tax 0
 * Never commit personal values. Do not expose this as a public HTTP route.
 */
import { addSaleForOwner } from "../lib/business.ts";
import { applySchema } from "../lib/db.ts";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return undefined;
  return process.argv[index + 1];
}

function dollarsToCents(value: string | undefined, required: boolean): number | null {
  if (value == null || value === "") {
    if (required) throw new Error("Missing amount");
    return null;
  }
  const cents = Math.round(Number(value) * 100);
  if (!Number.isSafeInteger(cents)) throw new Error(`Invalid amount: ${value}`);
  return cents;
}

await applySchema();
const saleType = arg("type") === "wholesale" ? "wholesale" : "retail";
const yearRaw = arg("year");
const id = await addSaleForOwner({
  soldOn: arg("sold-on") ?? "",
  year: yearRaw ? Number(yearRaw) : null,
  make: arg("make") ?? "",
  model: arg("model") ?? "",
  purchaseCents: dollarsToCents(arg("purchase"), true) ?? 0,
  saleCents: dollarsToCents(arg("sale"), true) ?? 0,
  saleType,
  taxCents: dollarsToCents(arg("tax"), false),
  profitCents: dollarsToCents(arg("profit"), false),
  notes: arg("notes") ?? null,
});
console.log(id);
