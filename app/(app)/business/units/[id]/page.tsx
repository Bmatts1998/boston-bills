import { notFound } from "next/navigation";
import { deleteUnitAction } from "@/app/(app)/business/actions";
import { ConfirmDelete } from "@/components/confirm-delete";
import { UnitForm } from "@/components/unit-form";
import { getUnit } from "@/lib/business";
import { requireOwner } from "@/lib/current-user";
import { isoDate, todayInZone } from "@/lib/dates";
import { NotFoundError } from "@/lib/errors";
import { formatAmountInput } from "@/lib/money";
import { formatShareInput } from "@/lib/validators";

export const metadata = { title: "Edit unit" };

export default async function EditUnitPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireOwner();
  const { id } = await params;
  let unit;
  try {
    unit = await getUnit(user, id);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }

  return (
    <div className="pt-2">
      <h1 className="text-3xl font-semibold tracking-tight">Edit unit</h1>
      <UnitForm
        defaultSoldOn={isoDate(todayInZone())}
        initial={{
          id: unit.id,
          name: unit.name,
          unitType: unit.unitType,
          purchase: formatAmountInput(unit.purchaseCents),
          expenses: formatAmountInput(unit.expenseCents),
          expectedSale: formatAmountInput(unit.expectedSaleCents),
          share: formatShareInput(unit.shareBps),
          status: unit.status,
          notes: unit.notes ?? "",
        }}
      />
      <div className="mt-8 border-t border-border pt-4">
        <ConfirmDelete
          action={deleteUnitAction}
          hidden={{ id: unit.id }}
          trigger="Delete"
          title={`Delete ${unit.name}?`}
          description="This removes the unit from business totals and net worth."
          confirmLabel="Delete"
        />
      </div>
    </div>
  );
}
