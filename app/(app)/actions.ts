"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  changePassword,
  COOKIE_NAME,
  createSession,
  deleteSession,
  sessionCookieOptions,
} from "@/lib/auth";
import { deleteBill, saveBill, setBillPaid } from "@/lib/bills";
import { todayInZone, formatWhen } from "@/lib/dates";
import { type ActionState } from "@/lib/errors";
import { publicOrigin } from "@/lib/http";
import {
  createInvite,
  revokeInvite,
  setMemberAccess,
} from "@/lib/invites";
import { requireOwner, requireUser } from "@/lib/current-user";
import { runAction } from "@/lib/run-action";
import {
  parseAmountToCents,
  parseBillName,
  parseDueDay,
  parsePaidFrom,
  parsePassword,
  parsePayUrl,
} from "@/lib/validators";

export async function saveBillAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const user = await requireOwner();
    const id = String(formData.get("id") ?? "");
    await saveBill(user, {
      id: id || undefined,
      name: parseBillName(String(formData.get("name") ?? "")),
      amountCents: parseAmountToCents(String(formData.get("amount") ?? "")),
      dueDay: parseDueDay(String(formData.get("dueDay") ?? "")),
      payUrl: parsePayUrl(String(formData.get("payUrl") ?? "")),
      autopay: formData.get("autopay") === "on",
      paidFrom: parsePaidFrom(String(formData.get("paidFrom") ?? "")),
    });
    revalidatePath("/");
    revalidatePath("/history");
    redirect("/");
  });
}

export async function deleteBillAction(formData: FormData): Promise<void> {
  await runAction(async () => {
    const user = await requireOwner();
    await deleteBill(user, String(formData.get("id") ?? ""));
    revalidatePath("/");
    revalidatePath("/history");
    redirect("/");
  });
}

export async function togglePaidAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const user = await requireOwner();
    const today = todayInZone();
    await setBillPaid(
      user,
      String(formData.get("billId") ?? ""),
      formData.get("intent") === "pay",
      today.year,
      today.month,
    );
    revalidatePath("/");
    revalidatePath("/history");
    return {};
  });
}

export async function logoutAction(): Promise<void> {
  await runAction(async () => {
    const jar = await cookies();
    const token = jar.get(COOKIE_NAME)?.value;
    await deleteSession(token);
    jar.set(COOKIE_NAME, "", sessionCookieOptions(0));
    redirect("/login");
  });
}

export async function changePasswordAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const user = await requireUser();
    const next = String(formData.get("next") ?? "");
    const confirm = String(formData.get("confirm") ?? "");
    if (next !== confirm) return { error: "Those passwords don’t match." };
    parsePassword(next);
    await changePassword(user.id, String(formData.get("current") ?? ""), next);
    const jar = await cookies();
    jar.set(COOKIE_NAME, await createSession(user.id), sessionCookieOptions());
    return { ok: "Password updated. Other devices will need to log in again." };
  });
}

export async function createInviteAction(
  _prev: ActionState,
  _formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const user = await requireOwner();
    const invite = await createInvite(user);
    const origin = publicOrigin(await headers());
    revalidatePath("/settings");
    return {
      inviteUrl: `${origin}/invite/${invite.token}`,
      expiresLabel: formatWhen(invite.expiresAt),
    };
  });
}

export async function revokeInviteAction(formData: FormData): Promise<void> {
  await runAction(async () => {
    const user = await requireOwner();
    await revokeInvite(user, String(formData.get("id") ?? ""));
    revalidatePath("/settings");
  });
}

export async function accessAction(formData: FormData): Promise<void> {
  await runAction(async () => {
    const user = await requireOwner();
    await setMemberAccess(
      user,
      String(formData.get("id") ?? ""),
      formData.get("allow") === "1",
    );
    revalidatePath("/settings");
    revalidatePath("/");
  });
}
