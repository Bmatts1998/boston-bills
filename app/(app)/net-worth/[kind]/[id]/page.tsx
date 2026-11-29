import { notFound } from "next/navigation";
import { NotFoundError } from "@/lib/errors";
import { deleteItemAction } from "@/app/(app)/net-worth/actions";
import { ConfirmDelete } from "@/components/confirm-delete";
import { ItemForm } from "@/components/item-form";
import { requireBudgetUser } from "@/lib/current-user";
import { formatAmountInput, formatApyInput } from "@/lib/money";
import { getAsset, getCash, getDebt } from "@/lib/networth";

const titles = {
  assets: "Edit asset",
  cash: "Edit account",
  debts: "Edit debt",
} as const;

export function generateMetadata({ params }: { params: Promise<{ kind: string }> }) {
  return params.then(({ kind }) => ({
    title: kind in titles ? titles[kind as keyof typeof titles] : "Net worth",
  }));
}

export default async function EditItemPage({
  params,
}: {
  params: Promise<{ kind: string; id: string }>;
}) {
  const user = await requireBudgetUser();
  const { kind, id } = await params;
  if (kind !== "assets" && kind !== "cash" && kind !== "debts") notFound();

  let initial: { id: string; name: string; amount: string; category?: string; notes?: string };
  try {
    initial =
      kind === "assets"
        ? await assetInitial(user, id)
        : kind === "cash"
          ? await cashInitial(user, id)
          : await debtInitial(user, id);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }

  return (
    <div className="pt-2">
      <h1 className="text-3xl font-semibold tracking-tight">{titles[kind]}</h1>
      <ItemForm kind={kind} initial={initial} />
      <div className="mt-8 border-t border-border pt-4">
        <ConfirmDelete
          action={deleteItemAction}
          hidden={{ kind, id }}
          trigger="Delete"
          title={`Delete ${initial.name}?`}
          description="This removes it from the totals. Today’s snapshot updates."
          confirmLabel="Delete"
        />
      </div>
    </div>
  );
}

async function assetInitial(user: Awaited<ReturnType<typeof requireBudgetUser>>, id: string) {
  const asset = await getAsset(user, id);
  return {
    id: asset.id,
    name: asset.name,
    amount: formatAmountInput(asset.valueCents),
    category: asset.category,
    notes: asset.notes ?? "",
    locked: asset.locked,
  };
}

async function cashInitial(user: Awaited<ReturnType<typeof requireBudgetUser>>, id: string) {
  const account = await getCash(user, id);
  return {
    id: account.id,
    name: account.name,
    amount: formatAmountInput(account.balanceCents),
    accountKind: account.accountKind ?? "",
    apy: formatApyInput(account.apyBps),
    notes: account.notes ?? "",
    locked: account.locked,
  };
}

async function debtInitial(user: Awaited<ReturnType<typeof requireBudgetUser>>, id: string) {
  const debt = await getDebt(user, id);
  return {
    id: debt.id,
    name: debt.name,
    amount: formatAmountInput(debt.balanceCents),
    notes: debt.notes ?? "",
  };
}
