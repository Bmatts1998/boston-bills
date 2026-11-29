import Link from "next/link";
import { notFound } from "next/navigation";
import { NetWorthChart } from "@/components/net-worth-chart";
import { QuickValue } from "@/components/quick-value";
import { requireUser } from "@/lib/current-user";
import { formatApy, formatMoney, formatAmountInput } from "@/lib/money";
import { loadNetWorth, type Asset, type CashAccount, type NamedBalance } from "@/lib/networth";

export const metadata = { title: "Net worth" };

export default async function NetWorthPage() {
  const user = await requireUser();
  if (user.role !== "owner" && user.role !== "family") notFound();
  const data = await loadNetWorth(user);
  const empty =
    data.assets.length + data.cash.length + data.debts.length === 0 && data.businessShareCents === 0 && data.cardDebtCents === 0;

  return (
    <div className="flex flex-col gap-4 pt-2">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Net worth</h1>
        <p className="mt-1 text-sm text-muted-foreground">Assets + cash − debts. Only you can see your net worth.</p>
      </header>

      {empty ? (
        <p className="text-lg leading-snug">
          Add what you own and what you owe. The total shows up here.
        </p>
      ) : (
        <section className="rounded-2xl bg-primary px-4 py-5 text-primary-foreground">
          <p className="text-4xl font-semibold tracking-tight tabular-nums">
            {formatMoney(data.totals.net)}
          </p>
          <dl className="mt-4 flex flex-col gap-1 text-base">
            <Row label="Assets" value={data.totals.assets} />
            <Row label="Spendable cash" value={data.totals.spendableCash} />
            {data.totals.setAside > 0 ? (
              <Row label="Set aside" value={data.totals.setAside} />
            ) : null}
            <Row label="Debts" value={data.totals.liabilities} />
          </dl>
        </section>
      )}

      <NetWorthChart snapshots={data.snapshots} />

      <Section
        title="Assets"
        addHref="/net-worth/assets/new"
        addLabel="Add asset"
        empty="No assets yet."
        count={data.assets.length}
      >
        {data.businessShareCents > 0 || user.role === "owner" ? (
          <BusinessShareRow amount={data.businessShareCents} />
        ) : null}
        {data.assets.map((asset) => (
          <AssetRow key={asset.id} asset={asset} />
        ))}
      </Section>

      <Section
        title="Cash"
        addHref="/net-worth/cash/new"
        addLabel="Add account"
        empty="No cash accounts yet."
        count={data.cash.length}
      >
        {data.cash.map((account) => (
          <CashRow key={account.id} account={account} />
        ))}
      </Section>

      <Section
        title="Debts"
        addHref="/net-worth/debts/new"
        addLabel="Add debt"
        empty="No debts yet."
        count={data.debts.length + (data.cardDebtCents > 0 ? 1 : 0)}
      >
        {data.cardDebtCents > 0 ? <CardDebtRow amount={data.cardDebtCents} /> : null}
        {data.debts.map((debt) => (
          <BalanceRow key={debt.id} kind="debts" item={debt} hrefBase="/net-worth/debts" />
        ))}
      </Section>
    </div>
  );
}

function Row({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="opacity-80">{label}</dt>
      <dd className="font-semibold tabular-nums">{formatMoney(value)}</dd>
    </div>
  );
}

function Section({
  title,
  addHref,
  addLabel,
  empty,
  count,
  children,
}: {
  title: string;
  addHref: string;
  addLabel: string;
  empty: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">{title}</h2>
        <Link href={addHref} className="inline-flex h-12 items-center text-base font-medium text-primary">
          {addLabel}
        </Link>
      </div>
      {count === 0 ? <p className="text-base text-muted-foreground">{empty}</p> : children}
    </section>
  );
}

function BusinessShareRow({ amount }: { amount: number }) {
  return (
    <article className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold">Business inventory</h3>
          <p className="text-sm text-muted-foreground">Your share of in-stock units</p>
        </div>
        <Link href="/business" className="text-base font-medium text-primary">
          View
        </Link>
      </div>
      <p className="mt-3 text-2xl font-semibold tabular-nums">{formatMoney(amount)}</p>
    </article>
  );
}

function AssetRow({ asset }: { asset: Asset }) {
  return (
    <article className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold">{asset.name}</h3>
          <p className="text-sm text-muted-foreground">
            {asset.category}
            {asset.locked ? " · Locked / long-term" : ""}
          </p>
        </div>
        <Link href={`/net-worth/assets/${asset.id}`} className="text-base font-medium text-primary">
          Edit
        </Link>
      </div>
      {asset.notes ? <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{asset.notes}</p> : null}
      <QuickValue
        kind="assets"
        id={asset.id}
        amount={formatAmountInput(asset.valueCents)}
        label={`${asset.name} value`}
      />
    </article>
  );
}

function CashRow({ account }: { account: CashAccount }) {
  const detail = [
    account.accountKind,
    account.apyBps == null ? null : `${formatApy(account.apyBps)} APY`,
    account.locked ? "Untouchable" : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <article className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold">{account.name}</h3>
          {detail ? <p className="text-sm text-muted-foreground">{detail}</p> : null}
        </div>
        <Link href={`/net-worth/cash/${account.id}`} className="text-base font-medium text-primary">
          Edit
        </Link>
      </div>
      {account.notes ? <p className="mt-2 text-sm text-muted-foreground">{account.notes}</p> : null}
      <QuickValue
        kind="cash"
        id={account.id}
        amount={formatAmountInput(account.balanceCents)}
        label={`${account.name} balance`}
      />
    </article>
  );
}

function BalanceRow({
  kind,
  item,
  hrefBase,
}: {
  kind: "cash" | "debts";
  item: NamedBalance;
  hrefBase: string;
}) {
  return (
    <article className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-lg font-semibold">{item.name}</h3>
        <Link href={`${hrefBase}/${item.id}`} className="text-base font-medium text-primary">
          Edit
        </Link>
      </div>
      {item.notes ? <p className="mt-2 text-sm text-muted-foreground">{item.notes}</p> : null}
      <QuickValue
        kind={kind}
        id={item.id}
        amount={formatAmountInput(item.balanceCents)}
        label={`${item.name} balance`}
      />
    </article>
  );
}

function CardDebtRow({ amount }: { amount: number }) {
  return (
    <Link
      href="/cards"
      className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4"
    >
      <div>
        <p className="text-lg font-semibold">Credit cards</p>
        <p className="text-sm text-muted-foreground">Unpaid charges</p>
      </div>
      <p className="text-lg font-semibold tabular-nums">{formatMoney(amount)}</p>
    </Link>
  );
}
