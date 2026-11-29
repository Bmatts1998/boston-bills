"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireBudgetUser } from "@/lib/current-user";
import { NotFoundError, type ActionState } from "@/lib/errors";
import {
  deleteOwnedItem,
  saveAsset,
  saveCash,
  saveDebt,
  updateAssetValue,
  updateCashValue,
  updateDebtValue,
} from "@/lib/networth";
import { runAction } from "@/lib/run-action";
import {
  parseApy,
  parseCashKind,
  parseCategory,
  parseItemName,
  parseNotes,
  parseChecked,
  parseRequiredCents,
} from "@/lib/validators";

function kindOf(value: string): "assets" | "cash" | "debts" {
  if (value === "assets" || value === "cash" || value === "debts") return value;
  throw new NotFoundError();
}

export async function saveItemAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const user = await requireBudgetUser();
    const kind = kindOf(String(formData.get("kind") ?? ""));
    const id = String(formData.get("id") ?? "");
    const name = parseItemName(String(formData.get("name") ?? ""));
    const amount = parseRequiredCents(String(formData.get("amount") ?? ""));
    if (kind === "assets") {
      await saveAsset(user, {
        id: id || undefined,
        name,
        category: parseCategory(String(formData.get("category") ?? "")),
        valueCents: amount,
        notes: parseNotes(String(formData.get("notes") ?? "")),
        locked: parseChecked(formData.get("locked")),
      });
    } else if (kind === "cash") {
      await saveCash(user, {
        id: id || undefined,
        name,
        balanceCents: amount,
        accountKind: parseCashKind(String(formData.get("accountKind") ?? "")),
        apyBps: parseApy(String(formData.get("apy") ?? "")),
        notes: parseNotes(String(formData.get("notes") ?? "")),
        locked: parseChecked(formData.get("locked")),
      });
    } else {
      await saveDebt(user, {
        id: id || undefined,
        name,
        balanceCents: amount,
        notes: parseNotes(String(formData.get("notes") ?? "")),
      });
    }
    revalidatePath("/net-worth");
    revalidatePath("/business");
    redirect("/net-worth");
  });
}

export async function updateValueAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const user = await requireBudgetUser();
    const kind = kindOf(String(formData.get("kind") ?? ""));
    const id = String(formData.get("id") ?? "");
    const amount = parseRequiredCents(String(formData.get("value") ?? ""));
    if (kind === "assets") await updateAssetValue(user, id, amount);
    else if (kind === "cash") await updateCashValue(user, id, amount);
    else await updateDebtValue(user, id, amount);
    revalidatePath("/net-worth");
    revalidatePath("/business");
    return {};
  });
}

export async function deleteItemAction(formData: FormData): Promise<void> {
  await runAction(async () => {
    const user = await requireBudgetUser();
    const kind = kindOf(String(formData.get("kind") ?? ""));
    await deleteOwnedItem(user, kind, String(formData.get("id") ?? ""));
    revalidatePath("/net-worth");
    revalidatePath("/business");
    redirect("/net-worth");
  });
}
