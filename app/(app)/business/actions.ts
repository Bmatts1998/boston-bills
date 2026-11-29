"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { deleteSale, deleteUnit, saveSale, saveUnit, type SaleInput } from "@/lib/business";
import { requireOwner } from "@/lib/current-user";
import type { ActionState } from "@/lib/errors";
import { runAction } from "@/lib/run-action";
import {
  parseChecked,
  parseItemName,
  parseMake,
  parseModel,
  parseNotes,
  parseOptionalCents,
  parseOptionalYear,
  parseRequiredCents,
  parseSaleType,
  parseSharePercent,
  parseSoldOn,
  parseUnitStatus,
  parseUnitType,
} from "@/lib/validators";

function refresh(): void {
  revalidatePath("/business");
  revalidatePath("/net-worth");
}

function saleFromForm(formData: FormData, unitId?: string | null): SaleInput {
  const saleType = parseSaleType(String(formData.get("saleType") ?? ""));
  const tax = parseOptionalCents(String(formData.get("tax") ?? ""));
  return {
    id: String(formData.get("id") ?? "") || undefined,
    unitId: unitId || String(formData.get("unitId") ?? "") || null,
    soldOn: parseSoldOn(String(formData.get("soldOn") ?? "")),
    year: parseOptionalYear(String(formData.get("year") ?? "")),
    make: parseMake(String(formData.get("make") ?? "")),
    model: parseModel(String(formData.get("model") ?? "")),
    purchaseCents: parseRequiredCents(String(formData.get("purchase") ?? "")),
    saleCents: parseRequiredCents(String(formData.get("sale") ?? "")),
    saleType,
    taxCents: saleType === "wholesale" ? null : tax,
    profitCents: parseOptionalCents(String(formData.get("profit") ?? "")),
    notes: parseNotes(String(formData.get("notes") ?? "")),
  };
}

export async function saveUnitAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const user = await requireOwner();
    const status = parseUnitStatus(String(formData.get("status") ?? ""));
    const createSale = status === "sold" && parseChecked(formData.get("createSale"));
    await saveUnit(
      user,
      {
        id: String(formData.get("id") ?? "") || undefined,
        name: parseItemName(String(formData.get("name") ?? "")),
        unitType: parseUnitType(String(formData.get("unitType") ?? "")),
        purchaseCents: parseRequiredCents(String(formData.get("purchase") ?? "")),
        expenseCents: parseOptionalCents(String(formData.get("expenses") ?? "")) ?? 0,
        expectedSaleCents: parseOptionalCents(String(formData.get("expectedSale") ?? "")),
        shareBps: parseSharePercent(String(formData.get("share") ?? "50")),
        status,
        notes: parseNotes(String(formData.get("notes") ?? "")),
      },
      createSale ? saleFromForm(formData, String(formData.get("id") ?? "") || null) : null,
    );
    refresh();
    redirect("/business");
  });
}

export async function saveSaleAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const user = await requireOwner();
    await saveSale(user, saleFromForm(formData));
    refresh();
    redirect("/business");
  });
}

export async function deleteUnitAction(formData: FormData): Promise<void> {
  await runAction(async () => {
    const user = await requireOwner();
    await deleteUnit(user, String(formData.get("id") ?? ""));
    refresh();
    redirect("/business");
  });
}

export async function deleteSaleAction(formData: FormData): Promise<void> {
  await runAction(async () => {
    const user = await requireOwner();
    await deleteSale(user, String(formData.get("id") ?? ""));
    refresh();
    redirect("/business");
  });
}
