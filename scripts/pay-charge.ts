/**
 * Simple path for Budget Boi to record a payment on an owner card charge.
 * Usage: DATABASE_URL=... npx tsx scripts/pay-charge.ts --id CHARGE_ID \
 *   --amount 40 --account "Personal checking" --date 2026-11-29
 * --account can be a name or an account_key like personal_checking.
 * Never commit personal values. Do not expose this as a public HTTP route.
 */
import { recordChargePaymentForOwner } from "../lib/cards.ts";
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

const account = arg("account") ?? "";
const looksLikeKey = /^[a-z0-9_]+$/.test(account) && account.includes("_");
await applySchema();
await recordChargePaymentForOwner({
  chargeId: arg("id") ?? "",
  amountCents: dollarsToCents(arg("amount")),
  paidOn: arg("date") ?? "",
  accountKey: looksLikeKey ? account : undefined,
  accountName: looksLikeKey ? undefined : account,
});
console.log("ok");
