import { SaleForm } from "@/components/sale-form";
import { getUnit, salePrefillFromUnit } from "@/lib/business";
import { requireOwner } from "@/lib/current-user";
import { isoDate, todayInZone } from "@/lib/dates";
import { NotFoundError } from "@/lib/errors";
import { formatAmountInput } from "@/lib/money";

export const metadata = { title: "Add sale" };

export default async function NewSalePage({
  searchParams,
}: {
  searchParams: Promise<{ unit?: string }>;
}) {
  const user = await requireOwner();
  const { unit: unitId } = await searchParams;
  const today = isoDate(todayInZone());
  let initial = {
    soldOn: today,
    year: "",
    make: "",
    model: "",
    purchase: "",
    sale: "",
    saleType: "retail",
    tax: "",
    profit: "",
    notes: "",
    unitId: "",
  };
  if (unitId) {
    try {
      const unit = await getUnit(user, unitId);
      const prefill = salePrefillFromUnit(unit);
      initial = {
        ...initial,
        unitId: unit.id,
        year: prefill.year ? String(prefill.year) : "",
        make: prefill.make,
        model: prefill.model,
        purchase: formatAmountInput(prefill.purchaseCents),
        sale: formatAmountInput(prefill.saleCents || null),
      };
    } catch (error) {
      if (!(error instanceof NotFoundError)) throw error;
    }
  }

  return (
    <div className="pt-2">
      <h1 className="text-3xl font-semibold tracking-tight">Add sale</h1>
      <SaleForm initial={initial} />
    </div>
  );
}
