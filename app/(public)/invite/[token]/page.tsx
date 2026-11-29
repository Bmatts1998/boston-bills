import { notFound } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { acceptInviteAction } from "@/app/(public)/actions";
import { prepareDatabase } from "@/lib/bootstrap";
import { ownerName } from "@/lib/auth";
import { findOpenInvite } from "@/lib/invites";

export const metadata = { title: "Create a login" };

export default async function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  await prepareDatabase();
  const { token } = await params;
  const invite = await findOpenInvite(token);
  if (!invite) notFound();
  const owner = await ownerName();
  const family = invite.kind === "family";

  return (
    <div className="flex flex-1 flex-col justify-center">
      <h1 className="text-4xl font-semibold tracking-tight">Create your login</h1>
      <p className="mt-3 text-lg leading-snug text-muted-foreground">
        {family
          ? `${owner} invited you to keep your own bills and net worth here, separate from everyone else. We’ll email you a 6-digit code to verify your address.`
          : `${owner} has to allow access before you can see their bills. You won’t be able to change them, and we’ll email you a 6-digit code to verify your address.`}
      </p>
      <AuthForm action={acceptInviteAction} mode="invite" token={token} />
    </div>
  );
}
