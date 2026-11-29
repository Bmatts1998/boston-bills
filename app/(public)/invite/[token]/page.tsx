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

  return (
    <div className="flex flex-1 flex-col justify-center">
      <h1 className="text-4xl font-semibold tracking-tight">Create your login</h1>
      <p className="mt-3 text-lg leading-snug text-muted-foreground">
        {owner} has to allow access before you can see anything. You won’t be able to change bills.
      </p>
      <AuthForm action={acceptInviteAction} mode="invite" token={token} />
    </div>
  );
}
