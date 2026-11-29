import { BillForm } from "@/components/bill-form";
import { requireBudgetUser } from "@/lib/current-user";

export const metadata = { title: "Add bill" };

export default async function NewBillPage() {
  await requireBudgetUser();
  return (
    <div className="pt-2">
      <h1 className="text-3xl font-semibold tracking-tight">Add bill</h1>
      <BillForm />
    </div>
  );
}
