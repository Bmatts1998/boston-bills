import { notFound } from "next/navigation";
import { ItemForm } from "@/components/item-form";
import { requireBudgetUser } from "@/lib/current-user";

const copy = {
  assets: "Add asset",
  cash: "Add cash account",
  debts: "Add debt",
} as const;

export function generateMetadata({ params }: { params: Promise<{ kind: string }> }) {
  return params.then(({ kind }) => ({
    title: kind in copy ? copy[kind as keyof typeof copy] : "Net worth",
  }));
}

export default async function NewItemPage({
  params,
}: {
  params: Promise<{ kind: string }>;
}) {
  await requireBudgetUser();
  const { kind } = await params;
  if (kind !== "assets" && kind !== "cash" && kind !== "debts") notFound();
  return (
    <div className="pt-2">
      <h1 className="text-3xl font-semibold tracking-tight">{copy[kind]}</h1>
      <ItemForm kind={kind} />
    </div>
  );
}
