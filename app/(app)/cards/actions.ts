"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { deleteCharge, recordChargePayment, saveCharge } from "@/lib/cards";
import { requireBudgetUser } from "@/lib/current-user";
import { NotFoundError, type ActionState } from "@/lib/errors";
import { runAction } from "@/lib/run-action";
import {
  isUuid,
  parseCardName,
  parseChargeCategory,
  parseChargeDescription,
  parseOnDate,
  parseRequiredCents,
} from "@/lib/validators";

function refresh(): void {
  revalidatePath("/cards");
  revalidatePath("/net-worth");
  revalidatePath("/business");
  revalidatePath("/");
}

export async function saveChargeAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const user = await requireBudgetUser();
    await saveCharge(user, {
      chargedOn: parseOnDate(String(formData.get("chargedOn") ?? "")),
      description: parseChargeDescription(String(formData.get("description") ?? "")),
      amountCents: parseRequiredCents(String(formData.get("amount") ?? "")),
      category: parseChargeCategory(String(formData.get("category") ?? "")),
      cardName: parseCardName(String(formData.get("cardName") ?? "")),
    });
    refresh();
    redirect("/cards");
  });
}

export async function payChargeAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const user = await requireBudgetUser();
    const chargeId = String(formData.get("chargeId") ?? "");
    if (!isUuid(chargeId)) throw new NotFoundError();
    await recordChargePayment(user, {
      chargeId,
      amountCents: parseRequiredCents(String(formData.get("amount") ?? "")),
      paidOn: parseOnDate(String(formData.get("paidOn") ?? "")),
      accountId: String(formData.get("accountId") ?? ""),
    });
    refresh();
    return {};
  });
}

export async function deleteChargeAction(formData: FormData): Promise<void> {
  await runAction(async () => {
    const user = await requireBudgetUser();
    await deleteCharge(user, String(formData.get("id") ?? ""));
    refresh();
    redirect("/cards");
  });
}
