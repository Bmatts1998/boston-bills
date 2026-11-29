import { notFound } from "next/navigation";
import { deleteBillAction } from "@/app/(app)/actions";
import { BillForm } from "@/components/bill-form";
import { ConfirmDelete } from "@/components/confirm-delete";
import { getBill } from "@/lib/bills";
import { requireOwner } from "@/lib/current-user";

export const metadata = { title: "Edit bill" };

export default async function EditBillPage({ params }: { params: Promise<{ id: string }> }) {
  await requireOwner();
  const { id } = await params;
  const bill = await getBill(id);
  if (!bill) notFound();

  return (
    <div className="pt-2">
      <h1 className="text-3xl font-semibold tracking-tight">Edit {bill.name}</h1>
      <BillForm bill={bill} />
      <div className="mt-8 border-t border-border pt-4">
        <ConfirmDelete
          action={deleteBillAction}
          hidden={{ id: bill.id }}
          trigger="Delete bill"
          title={`Delete ${bill.name}?`}
          description="This removes the bill and the record of when it was paid."
          confirmLabel="Delete bill"
        />
      </div>
    </div>
  );
}
