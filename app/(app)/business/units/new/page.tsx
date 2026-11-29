import { UnitForm } from "@/components/unit-form";
import { requireOwner } from "@/lib/current-user";
import { isoDate, todayInZone } from "@/lib/dates";

export const metadata = { title: "Add unit" };

export default async function NewUnitPage() {
  await requireOwner();
  return (
    <div className="pt-2">
      <h1 className="text-3xl font-semibold tracking-tight">Add unit</h1>
      <UnitForm defaultSoldOn={isoDate(todayInZone())} />
    </div>
  );
}
