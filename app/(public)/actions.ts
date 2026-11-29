"use server";

import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import {
  COOKIE_NAME,
  createOwner,
  createSession,
  issueTrustedDevice,
  login,
  ownerExists,
  PENDING_COOKIE,
  sessionCookieOptions,
  TRUSTED_COOKIE,
} from "@/lib/auth";
import { prepareDatabase } from "@/lib/bootstrap";
import {
  deletePendingAuth,
  latestUnusedCodeEmail,
  loadUserEmail,
  pendingCookieOptions,
  readPendingAuth,
  sendEmailCode,
  trustedCookieOptions,
  verifyEmailCode,
} from "@/lib/codes";
import { type ActionState } from "@/lib/errors";
import { clientIp, publicOrigin } from "@/lib/http";
import { acceptInvite } from "@/lib/invites";
import { markEmailVerified } from "@/lib/auth";
import { mailConfigured, maskEmail } from "@/lib/mail";
import { runAction } from "@/lib/run-action";
import { parseEmail, parseEmailCode, parsePassword } from "@/lib/validators";

async function setSession(token: string) {
  const jar = await cookies();
  jar.set(COOKIE_NAME, token, sessionCookieOptions());
}

async function setPending(token: string) {
  const jar = await cookies();
  jar.set(PENDING_COOKIE, token, pendingCookieOptions());
}

async function clearPending() {
  const jar = await cookies();
  jar.set(PENDING_COOKIE, "", { ...pendingCookieOptions(), maxAge: 0 });
}

export async function loginAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    await prepareDatabase();
    const jar = await cookies();
    const result = await login(
      String(formData.get("name") ?? ""),
      String(formData.get("password") ?? ""),
      clientIp(await headers()),
      jar.get(TRUSTED_COOKIE)?.value,
    );
    if (!result.ok) return { error: result.error };
    if ("pendingToken" in result) {
      await setPending(result.pendingToken);
      return {
        needsCode: true,
        emailMasked: result.emailMasked,
        purpose: "login",
      };
    }
    await setSession(result.token);
    redirect("/");
  }, "Couldn’t log in. Try again.");
}

export async function setupAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    await prepareDatabase();
    if (await ownerExists()) notFound();
    const password = String(formData.get("password") ?? "");
    const confirm = String(formData.get("confirm") ?? "");
    if (password !== confirm) return { error: "Those passwords don’t match." };
    parsePassword(password);
    const created = await createOwner(process.env.OWNER_NAME?.trim() || "Boston", password);
    if (!created) notFound();
    await setSession(await createSession(created.id));
    redirect("/");
  }, "Couldn’t finish setup. Try again.");
}

export async function acceptInviteAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    await prepareDatabase();
    const password = String(formData.get("password") ?? "");
    const confirm = String(formData.get("confirm") ?? "");
    if (password !== confirm) return { error: "Those passwords don’t match." };
    parseEmail(String(formData.get("email") ?? ""));
    const created = await acceptInvite(
      String(formData.get("token") ?? ""),
      String(formData.get("name") ?? ""),
      password,
      String(formData.get("email") ?? ""),
    );
    await setPending(created.pendingToken);
    return {
      needsCode: true,
      emailMasked: created.emailMasked,
      purpose: "signup",
    };
  }, "Couldn’t create that login. Try again.");
}

export async function verifyCodeAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    await prepareDatabase();
    const jar = await cookies();
    const pending = await readPendingAuth(jar.get(PENDING_COOKIE)?.value);
    if (!pending) {
      return { error: "That code step expired. Start again from the beginning." };
    }
    const code = parseEmailCode(String(formData.get("code") ?? ""));
    const verified = await verifyEmailCode(pending.userId, pending.purpose, code);
    if (pending.purpose === "signup" || pending.purpose === "verify_email") {
      await markEmailVerified(pending.userId, verified.email);
    }
    await deletePendingAuth(jar.get(PENDING_COOKIE)?.value);
    await clearPending();
    if (pending.purpose === "verify_email") {
      redirect("/settings");
    }
    await setSession(await createSession(pending.userId));
    if (formData.get("trust") === "on") {
      jar.set(TRUSTED_COOKIE, await issueTrustedDevice(pending.userId), trustedCookieOptions());
    }
    redirect("/");
  }, "Couldn’t verify that code. Try again.");
}

export async function resendCodeAction(
  _prev: ActionState,
  _formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    await prepareDatabase();
    const jar = await cookies();
    const pending = await readPendingAuth(jar.get(PENDING_COOKIE)?.value);
    if (!pending) {
      return { error: "That code step expired. Start again from the beginning." };
    }
    const stored = await loadUserEmail(pending.userId);
    const email =
      (await latestUnusedCodeEmail(pending.userId, pending.purpose)) || stored.email;
    if (!email) return { error: "No email is on this account yet." };
    if (!mailConfigured()) {
      return { error: "Email sending isn’t set up yet." };
    }
    const sent = await sendEmailCode(pending.userId, email, pending.purpose);
    return {
      needsCode: true,
      emailMasked: sent.emailMasked,
      purpose: pending.purpose,
      ok: `A new code was sent to ${sent.emailMasked}.`,
    };
  }, "Couldn’t send a new code. Try again.");
}

export async function inviteOrigin(): Promise<string> {
  return publicOrigin(await headers());
}

export async function pendingEmailMasked(): Promise<string | null> {
  await prepareDatabase();
  const jar = await cookies();
  const pending = await readPendingAuth(jar.get(PENDING_COOKIE)?.value);
  if (!pending) return null;
  const stored = await loadUserEmail(pending.userId);
  if (stored.email) return maskEmail(stored.email);
  return "your email";
}
