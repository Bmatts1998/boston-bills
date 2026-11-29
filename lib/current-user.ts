import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { COOKIE_NAME, userFromSessionToken, type User } from "./auth";
import { prepareDatabase } from "./bootstrap";

export async function getCurrentUser(): Promise<User | null> {
  await prepareDatabase();
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  return userFromSessionToken(token);
}

export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireOwner(): Promise<User> {
  const user = await requireUser();
  if (user.role !== "owner") notFound();
  return user;
}
