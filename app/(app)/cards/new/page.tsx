import { ChargeForm } from "@/components/charge-form";
import { requireBudgetUser } from "@/lib/current-user";
import { isoDate, todayInZone } from "@/lib/dates";

export const metadata = { title: "Add charge" };

export default async function NewChargePage() {
  await requireBudgetUser();
  return (
    <div className="pt-2">
      <h1 className="text-3xl font-semibold tracking-tight">Add charge</h1>
      <ChargeForm defaultDate={isoDate(todayInZone())} />
    </div>
  );
}
