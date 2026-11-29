"use server";

import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import {
  COOKIE_NAME,
  createOwner,
  createSession,
  login,
  ownerExists,
  sessionCookieOptions,
} from "@/lib/auth";
import { prepareDatabase } from "@/lib/bootstrap";
import { type ActionState } from "@/lib/errors";
import { clientIp, publicOrigin } from "@/lib/http";
import { acceptInvite } from "@/lib/invites";
import { runAction } from "@/lib/run-action";
import { parsePassword } from "@/lib/validators";

async function setSession(token: string) {
  const jar = await cookies();
  jar.set(COOKIE_NAME, token, sessionCookieOptions());
}

export async function loginAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return runAction(async () => {
    await prepareDatabase();
    const result = await login(
      String(formData.get("name") ?? ""),
      String(formData.get("password") ?? ""),
      clientIp(await headers()),
    );
    if (!result.ok) return { error: result.error };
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
    const created = await acceptInvite(
      String(formData.get("token") ?? ""),
      String(formData.get("name") ?? ""),
      password,
    );
    await setSession(await createSession(created.id));
    redirect("/");
  }, "Couldn’t create that login. Try again.");
}

export async function inviteOrigin(): Promise<string> {
  return publicOrigin(await headers());
}
