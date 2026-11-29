import { BillForm } from "@/components/bill-form";
import { requireOwner } from "@/lib/current-user";

export const metadata = { title: "Add bill" };

export default async function NewBillPage() {
  await requireOwner();
  return (
    <div className="pt-2">
      <h1 className="text-3xl font-semibold tracking-tight">Add bill</h1>
      <BillForm />
    </div>
  );
}
