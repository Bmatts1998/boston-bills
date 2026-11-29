import Link from "next/link";
import { ChargePayForm } from "@/components/charge-pay-form";
import { buttonVariants } from "@/components/ui/button";
import { loadCards } from "@/lib/cards";
import { requireBudgetUser } from "@/lib/current-user";
import { isoDate, todayInZone } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { deleteChargeAction } from "./actions";

export const metadata = { title: "Cards" };

export default async function CardsPage() {
  const user = await requireBudgetUser();
  const data = await loadCards(user);
  const today = isoDate(todayInZone());

  return (
    <div className="flex flex-col gap-6 pt-2">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Cards</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Track unpaid credit card charges. Paying a charge takes the money out of an account so
          net worth stays accurate.
        </p>
      </header>

      <section className="rounded-2xl bg-primary px-4 py-5 text-primary-foreground">
        <p className="text-sm opacity-80">Unpaid</p>
        <p className="text-4xl font-semibold tracking-tight tabular-nums">
          {formatMoney(data.unpaidTotalCents)}
        </p>
        <dl className="mt-4 flex flex-col gap-1 text-base">
          <div className="flex justify-between gap-3">
            <dt className="opacity-80">Personal</dt>
            <dd className="font-semibold tabular-nums">{formatMoney(data.unpaidPersonalCents)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="opacity-80">Business</dt>
            <dd className="font-semibold tabular-nums">{formatMoney(data.unpaidBusinessCents)}</dd>
          </div>
        </dl>
      </section>

      <p className="text-sm text-muted-foreground">
        Autopay bills that are paid from a credit card, like Massage Envy, already show up here
        when they run. Don’t add those charges a second time.
      </p>

      <div>
        <Link href="/cards/new" className={buttonVariants({ className: "h-12 w-full text-base" })}>
          Add charge
        </Link>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">Unpaid charges</h2>
        {data.unpaid.length === 0 ? (
          <p className="text-base text-muted-foreground">No unpaid charges.</p>
        ) : (
          data.unpaid.map((charge) => (
            <article key={charge.id} className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-xl font-semibold tracking-tight">{charge.description}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {charge.chargedOn} · {charge.category}
                    {charge.cardName ? ` · ${charge.cardName}` : ""}
                    {charge.billId ? " · From a bill" : ""}
                  </p>
                </div>
                <p className="text-xl font-semibold tabular-nums">{formatMoney(charge.unpaidCents)}</p>
              </div>
              {charge.paidCents > 0 ? (
                <p className="mt-1 text-sm text-muted-foreground">
                  Paid {formatMoney(charge.paidCents)} of {formatMoney(charge.amountCents)}
                </p>
              ) : null}
              <ChargePayForm
                chargeId={charge.id}
                unpaidCents={charge.unpaidCents}
                defaultDate={today}
                accounts={data.accounts}
              />
              {charge.payments.length === 0 && !charge.billId ? (
                <form action={deleteChargeAction} className="mt-2">
                  <input type="hidden" name="id" value={charge.id} />
                  <button type="submit" className="h-12 text-base font-medium text-destructive">
                    Remove charge
                  </button>
                </form>
              ) : null}
            </article>
          ))
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">Paid history</h2>
        {data.paid.length === 0 ? (
          <p className="text-base text-muted-foreground">No paid charges yet.</p>
        ) : (
          data.paid.map((charge) => (
            <article key={charge.id} className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold tracking-tight">{charge.description}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {charge.chargedOn} · {charge.category}
                    {charge.cardName ? ` · ${charge.cardName}` : ""}
                  </p>
                </div>
                <p className="font-semibold tabular-nums">{formatMoney(charge.amountCents)}</p>
              </div>
              <ul className="mt-2 flex flex-col gap-1 text-sm text-muted-foreground">
                {charge.payments.map((payment) => (
                  <li key={payment.id}>
                    Paid {formatMoney(payment.amountCents)} on {payment.paidOn} from {payment.accountName}
                  </li>
                ))}
              </ul>
            </article>
          ))
        )}
      </section>
    </div>
  );
}
