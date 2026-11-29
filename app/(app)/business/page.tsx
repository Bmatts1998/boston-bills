import Link from "next/link";
import { QuickValue } from "@/components/quick-value";
import { loadBusiness } from "@/lib/business";
import { requireOwner } from "@/lib/current-user";
import { formatAmountInput, formatMoney } from "@/lib/money";
import { formatShareInput } from "@/lib/validators";

export const metadata = { title: "Business" };

export default async function BusinessPage() {
  const user = await requireOwner();
  const data = await loadBusiness(user);
  const sold = data.units.filter((unit) => unit.status === "sold");

  return (
    <div className="flex flex-col gap-6 pt-2">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Business</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Units you paid cash for, your share, and a sales log. Only you can see this.
        </p>
        <Link href="/cards" className="mt-3 inline-flex h-12 items-center text-base font-medium text-primary">
          Credit cards
        </Link>
      </header>

      <section className="rounded-2xl bg-primary px-4 py-5 text-primary-foreground">
        <p className="text-sm opacity-80">Your share of in-stock units</p>
        <p className="text-4xl font-semibold tracking-tight tabular-nums">
          {formatMoney(data.totals.shareOfCostCents)}
        </p>
        <dl className="mt-4 flex flex-col gap-1 text-base">
          <Row label="Cost basis" value={data.totals.costBasisCents} />
          <Row label="Purchase" value={data.totals.purchaseCents} muted />
          <Row label="Expenses" value={data.totals.expenseCents} muted />
          <Row label="Units in stock" value={data.totals.inStockCount} money={false} />
        </dl>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">Units</h2>
          <Link href="/business/units/new" className="inline-flex h-12 items-center text-base font-medium text-primary">
            Add unit
          </Link>
        </div>
        {data.inStock.length === 0 ? (
          <p className="text-base text-muted-foreground">No units in stock yet.</p>
        ) : (
          data.inStock.map((unit) => (
            <article key={unit.id} className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold">{unit.name}</h3>
                  <p className="text-sm text-muted-foreground">
                    {unit.unitType} · {formatShareInput(unit.shareBps)}% yours
                  </p>
                </div>
                <Link href={`/business/units/${unit.id}`} className="text-base font-medium text-primary">
                  Edit
                </Link>
              </div>
              <dl className="mt-3 flex flex-col gap-1 text-base">
                <Row label="Purchase" value={unit.purchaseCents} muted />
                {unit.expenseCents > 0 ? <Row label="Expenses" value={unit.expenseCents} muted /> : null}
                <Row label="Cost basis" value={unit.costBasisCents} muted />
                <Row label="Your share" value={unit.shareOfCostCents} />
              </dl>
              {unit.notes ? <p className="mt-2 text-sm text-muted-foreground">{unit.notes}</p> : null}
            </article>
          ))
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">Future earnings</h2>
        {data.inStock.every((unit) => unit.expectedSaleCents == null) ? (
          <p className="text-base text-muted-foreground">Add an expected sale price to a unit to see profit.</p>
        ) : (
          <>
            <div className="rounded-2xl border border-border bg-card p-4">
              <dl className="flex flex-col gap-1 text-base">
                <Row label="Expected sale" value={data.totals.expectedSaleCents} muted />
                <Row label="Your share of sale" value={data.totals.shareOfExpectedSaleCents} />
                <Row label="Expected profit" value={data.totals.expectedProfitCents} muted />
                <Row label="Your share of profit" value={data.totals.shareOfExpectedProfitCents} />
              </dl>
            </div>
            {data.inStock.map((unit) =>
              unit.shareOfExpectedProfitCents == null ? null : (
                <div key={unit.id} className="flex items-baseline justify-between gap-3 text-base">
                  <p className="min-w-0 truncate">{unit.name}</p>
                  <p className="font-semibold tabular-nums">{formatMoney(unit.shareOfExpectedProfitCents)}</p>
                </div>
              ),
            )}
          </>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">Accounts</h2>
        {data.accounts.length === 0 ? (
          <p className="text-base text-muted-foreground">No business accounts yet.</p>
        ) : (
          data.accounts.map((account) => (
            <article key={account.id} className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold">{account.name}</h3>
                  {account.accountKind ? (
                    <p className="text-sm text-muted-foreground">{account.accountKind}</p>
                  ) : null}
                </div>
                <Link href={`/net-worth/cash/${account.id}`} className="text-base font-medium text-primary">
                  Edit
                </Link>
              </div>
              <QuickValue
                kind="cash"
                id={account.id}
                amount={formatAmountInput(account.balanceCents)}
                label={`${account.name} balance`}
              />
            </article>
          ))
        )}
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">Sales log</h2>
          <Link href="/business/sales/new" className="inline-flex h-12 items-center text-base font-medium text-primary">
            Add sale
          </Link>
        </div>
        {data.yearTotals.length > 0 ? (
          <div className="flex flex-col gap-3">
            {data.yearTotals.map((year) => (
              <article key={year.year} className="rounded-2xl border border-border bg-card p-4">
                <h3 className="text-lg font-semibold">{year.year}</h3>
                <dl className="mt-2 flex flex-col gap-1 text-base">
                  <Row label="Sales" value={year.salesCents} />
                  <Row label="Profit" value={year.profitCents} />
                  <Row label="Sales tax collected" value={year.taxCents} />
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Wholesale</dt>
                    <dd className="tabular-nums">
                      {year.wholesaleCount} · {formatMoney(year.wholesaleCents)}
                    </dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        ) : null}
        {data.sales.length === 0 ? (
          <p className="text-base text-muted-foreground">
            No sales logged yet. Past sales can be added here later.
          </p>
        ) : (
          data.sales.map((sale) => (
            <article key={sale.id} className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold">
                    {[sale.year, sale.make, sale.model].filter(Boolean).join(" ")}
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    {sale.soldOn} · {sale.saleType === "wholesale" ? "Wholesale to Andrew" : "Retail"}
                  </p>
                </div>
                <Link href={`/business/sales/${sale.id}`} className="text-base font-medium text-primary">
                  Edit
                </Link>
              </div>
              <dl className="mt-3 flex flex-col gap-1 text-base">
                <Row label="Sale" value={sale.saleCents} />
                <Row label="Profit" value={sale.profitCents} />
                {sale.saleType === "retail" && sale.taxCents != null ? (
                  <Row label="Sales tax" value={sale.taxCents} muted />
                ) : null}
              </dl>
            </article>
          ))
        )}
      </section>

      {sold.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">Sold units</h2>
          {sold.map((unit) => (
            <article key={unit.id} className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold">{unit.name}</h3>
                  <p className="text-sm text-muted-foreground">{unit.unitType} · Sold</p>
                </div>
                <Link href={`/business/units/${unit.id}`} className="text-base font-medium text-primary">
                  Edit
                </Link>
              </div>
            </article>
          ))}
        </section>
      ) : null}
    </div>
  );
}

function Row({
  label,
  value,
  muted = false,
  money = true,
}: {
  label: string;
  value: number;
  muted?: boolean;
  money?: boolean;
}) {
  return (
    <div className="flex justify-between gap-3">
      <dt className={muted ? "text-muted-foreground" : undefined}>{label}</dt>
      <dd className="font-semibold tabular-nums">{money ? formatMoney(value) : value}</dd>
    </div>
  );
}
