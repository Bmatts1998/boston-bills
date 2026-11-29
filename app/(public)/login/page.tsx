import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { loginAction } from "@/app/(public)/actions";
import { ownerExists } from "@/lib/auth";
import { prepareDatabase } from "@/lib/bootstrap";
import { getCurrentUser } from "@/lib/current-user";

export const metadata = { title: "Log in" };

export default async function LoginPage() {
  await prepareDatabase();
  const user = await getCurrentUser();
  if (user) redirect("/");
  const ready = await ownerExists();

  return (
    <div className="flex flex-1 flex-col justify-center">
      <h1 className="text-4xl font-semibold tracking-tight">Bills</h1>
      <p className="mt-2 text-lg text-muted-foreground">Boston’s monthly bills, kept private.</p>
      <AuthForm action={loginAction} mode="login" />
      {ready ? null : (
        <Link href="/setup" className="mt-6 inline-flex h-12 items-center text-base font-medium text-primary">
          First time here? Set a password
        </Link>
      )}
    </div>
  );
}
