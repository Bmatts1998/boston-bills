import { notFound } from "next/navigation";
import { deleteSaleAction } from "@/app/(app)/business/actions";
import { ConfirmDelete } from "@/components/confirm-delete";
import { SaleForm } from "@/components/sale-form";
import { getSale } from "@/lib/business";
import { requireOwner } from "@/lib/current-user";
import { NotFoundError } from "@/lib/errors";
import { formatAmountInput } from "@/lib/money";

export const metadata = { title: "Edit sale" };

export default async function EditSalePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireOwner();
  const { id } = await params;
  let sale;
  try {
    sale = await getSale(user, id);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }

  return (
    <div className="pt-2">
      <h1 className="text-3xl font-semibold tracking-tight">Edit sale</h1>
      <SaleForm
        initial={{
          id: sale.id,
          unitId: sale.unitId ?? "",
          soldOn: sale.soldOn,
          year: sale.year ? String(sale.year) : "",
          make: sale.make,
          model: sale.model,
          purchase: formatAmountInput(sale.purchaseCents),
          sale: formatAmountInput(sale.saleCents),
          saleType: sale.saleType,
          tax: formatAmountInput(sale.taxCents),
          profit: sale.profitOverridden ? formatAmountInput(sale.profitCents) : "",
          notes: sale.notes ?? "",
        }}
      />
      <div className="mt-8 border-t border-border pt-4">
        <ConfirmDelete
          action={deleteSaleAction}
          hidden={{ id: sale.id }}
          trigger="Delete"
          title="Delete this sale?"
          description="This removes it from the sales log and year totals. The unit stays as it is."
          confirmLabel="Delete"
        />
      </div>
    </div>
  );
}
