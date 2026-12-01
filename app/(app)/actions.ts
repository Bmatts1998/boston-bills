"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  changePassword,
  COOKIE_NAME,
  createSession,
  deleteSession,
  emailInUse,
  PENDING_COOKIE,
  sessionCookieOptions,
} from "@/lib/auth";
import { deleteBill, saveBill, setBillPaid } from "@/lib/bills";
import {
  createPendingAuth,
  pendingCookieOptions,
  sendEmailCode,
} from "@/lib/codes";
import { requireBudgetUser, requireOwner, requireUser } from "@/lib/current-user";
import { todayInZone, formatWhen } from "@/lib/dates";
import { type ActionState } from "@/lib/errors";
import { publicOrigin } from "@/lib/http";
import {
  createInvite,
  revokeInvite,
  setMemberAccess,
} from "@/lib/invites";
import { mailConfigured } from "@/lib/mail";
import { runAction } from "@/lib/run-action";
import {
  parseAmountToCents,
  parseBillName,
  parseDueDay,
  parseEmail,
  parseInviteKind,
  parseInterestMilliBps,
  parsePaidFrom,
  parsePassword,
  parsePayUrl,
} from "@/lib/validators";

export async function saveBillAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const user = await requireBudgetUser();
    const id = String(formData.get("id") ?? "");
    await saveBill(user, {
      id: id || undefined,
      name: parseBillName(String(formData.get("name") ?? "")),
      amountCents: parseAmountToCents(String(formData.get("amount") ?? "")),
      dueDay: parseDueDay(String(formData.get("dueDay") ?? "")),
      payUrl: parsePayUrl(String(formData.get("payUrl") ?? "")),
      autopay: formData.get("autopay") === "on",
      paidFrom: parsePaidFrom(String(formData.get("paidFrom") ?? "")),
      loanBalanceCents: parseAmountToCents(String(formData.get("loanBalance") ?? "")),
      interestMilliBps: parseInterestMilliBps(String(formData.get("interestRate") ?? "")),
    });
    revalidatePath("/");
    revalidatePath("/history");
    redirect("/");
  });
}

export async function deleteBillAction(formData: FormData): Promise<void> {
  await runAction(async () => {
    const user = await requireBudgetUser();
    await deleteBill(user, String(formData.get("id") ?? ""));
    revalidatePath("/");
    revalidatePath("/history");
    revalidatePath("/cards");
    revalidatePath("/net-worth");
    revalidatePath("/business");
    redirect("/");
  });
}

export async function togglePaidAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const user = await requireBudgetUser();
    const today = todayInZone();
    const paying = formData.get("intent") === "pay";
    await setBillPaid(
      user,
      String(formData.get("billId") ?? ""),
      paying,
      today.year,
      today.month,
      paying ? String(formData.get("payFrom") ?? "") : null,
    );
    revalidatePath("/");
    revalidatePath("/history");
    revalidatePath("/cards");
    revalidatePath("/net-worth");
    revalidatePath("/business");
    return {};
  });
}

export async function logoutAction(): Promise<void> {
  await runAction(async () => {
    const jar = await cookies();
    const token = jar.get(COOKIE_NAME)?.value;
    await deleteSession(token);
    jar.set(COOKIE_NAME, "", sessionCookieOptions(0));
    jar.set(PENDING_COOKIE, "", { ...pendingCookieOptions(), maxAge: 0 });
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
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const user = await requireOwner();
    const kind = parseInviteKind(String(formData.get("kind") ?? "viewer"));
    const invite = await createInvite(user, kind);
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

export async function requestEmailCodeAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    const user = await requireUser();
    if (!mailConfigured()) {
      return {
        error:
          "Email sending isn’t set up yet. Add SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and MAIL_FROM on the server, then try again.",
      };
    }
    const email = parseEmail(String(formData.get("email") ?? user.email ?? ""));
    if (await emailInUse(email, user.id)) {
      return { error: "That email is already in use. Choose another." };
    }
    const sent = await sendEmailCode(user.id, email, "verify_email");
    const jar = await cookies();
    jar.set(PENDING_COOKIE, await createPendingAuth(user.id, "verify_email"), pendingCookieOptions());
    return {
      needsCode: true,
      emailMasked: sent.emailMasked,
      purpose: "verify_email",
      ok: `A code was sent to ${sent.emailMasked}.`,
    };
  }, "Couldn’t send that email. Try again.");
}
