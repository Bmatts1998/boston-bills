import { notFound, redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { setupAction } from "@/app/(public)/actions";
import { ownerExists } from "@/lib/auth";
import { prepareDatabase } from "@/lib/bootstrap";
import { getCurrentUser } from "@/lib/current-user";

export const metadata = { title: "Set a password" };

export default async function SetupPage() {
  await prepareDatabase();
  if (await getCurrentUser()) redirect("/");
  if (await ownerExists()) notFound();

  return (
    <div className="flex flex-1 flex-col justify-center">
      <h1 className="text-4xl font-semibold tracking-tight">Set a password</h1>
      <p className="mt-3 text-lg leading-snug text-muted-foreground">
        This creates the only owner account, Boston. There is no public signup.
      </p>
      <AuthForm action={setupAction} mode="setup" />
    </div>
  );
}
