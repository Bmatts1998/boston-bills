import { logoutAction, accessAction, revokeInviteAction } from "@/app/(app)/actions";
import { EmailForm, InviteForm, PasswordForm } from "@/components/settings-forms";
import { SubmitButton } from "@/components/submit-button";
import { mailStatus } from "@/lib/auth";
import { requireUser } from "@/lib/current-user";
import { formatWhen } from "@/lib/dates";
import { listMembers, listOpenInvites } from "@/lib/invites";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await requireUser();
  const owner = user.role === "owner";
  const family = user.role === "family";
  const invites = owner ? await listOpenInvites(user) : [];
  const members = owner ? await listMembers(user) : [];
  const mail = mailStatus(user);
  const roleLabel = owner
    ? "Owner"
    : family
      ? "Family member · your own budget"
      : user.canViewBills
        ? "Can view bills"
        : "No access to bills yet";

  return (
    <div className="flex flex-col gap-8 pt-2">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-lg">{user.displayName}</p>
        <p className="text-sm text-muted-foreground">{roleLabel}</p>
      </header>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">Email</h2>
        {!mail.configured ? (
          <p className="rounded-2xl border border-border bg-secondary px-4 py-3 text-base leading-snug">
            Email sending isn’t set up yet, so sign-in codes and new accounts can’t be emailed.
            {owner
              ? " Add SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and MAIL_FROM on the server, then verify your email here. You can still log in with your password until that’s done."
              : " Ask the owner to finish email setup. You can still use your account."}
          </p>
        ) : !mail.emailVerified ? (
          <p className="rounded-2xl border border-border bg-secondary px-4 py-3 text-base leading-snug">
            {owner
              ? "Add and verify your email to turn on sign-in codes. Until then, your password still works so you won’t get locked out."
              : "Verify your email so we can send you a sign-in code."}
          </p>
        ) : (
          <p className="text-base text-muted-foreground">
            {mail.email} is verified. After your password, we’ll email a 6-digit sign-in code
            unless you trust the device for 30 days.
          </p>
        )}
        <EmailForm email={user.email} verified={user.emailVerified} />
      </section>

      {owner ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">Invite someone</h2>
          <p className="text-base text-muted-foreground">
            Only people you invite can create an account. A link works once, expires in 7 days, and
            you can revoke it. Choose a viewer of your bills, or a family member with their own
            separate budget.
          </p>
          <InviteForm />
          {invites.length > 0 ? (
            <ul className="flex flex-col gap-3">
              {invites.map((invite) => (
                <li key={invite.id} className="rounded-2xl border border-border bg-card p-4">
                  <p className="text-base">
                    {invite.kind === "family" ? "Family member" : "Viewer"} · Created{" "}
                    {formatWhen(invite.createdAt)}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Expires {formatWhen(invite.expiresAt)}
                  </p>
                  <form action={revokeInviteAction} className="mt-3">
                    <input type="hidden" name="id" value={invite.id} />
                    <SubmitButton
                      variant="outline"
                      className="h-12 text-base"
                      pendingLabel="Revoking…"
                    >
                      Revoke
                    </SubmitButton>
                  </form>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      {owner ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">People</h2>
          {members.length === 0 ? (
            <p className="text-base text-muted-foreground">No one else yet.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {members.map((member) => (
                <li key={member.id} className="rounded-2xl border border-border bg-card p-4">
                  <p className="text-lg font-medium">{member.displayName}</p>
                  <p className="text-sm text-muted-foreground">
                    {member.role === "family"
                      ? "Family member · their own budget"
                      : member.canViewBills
                        ? "Viewer · can view your bills"
                        : "Viewer · can’t see your bills"}
                    {member.emailVerified ? "" : " · email not verified yet"}
                  </p>
                  {member.role === "member" ? (
                    <form action={accessAction} className="mt-3">
                      <input type="hidden" name="id" value={member.id} />
                      <input type="hidden" name="allow" value={member.canViewBills ? "0" : "1"} />
                      <SubmitButton
                        variant="secondary"
                        className="h-12 text-base"
                        pendingLabel="Saving…"
                      >
                        {member.canViewBills ? "Revoke access" : "Allow view"}
                      </SubmitButton>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">Password</h2>
        <PasswordForm />
      </section>

      <form action={logoutAction}>
        <SubmitButton variant="outline" className="h-12 w-full text-base" pendingLabel="Logging out…">
          Log out
        </SubmitButton>
      </form>

      {owner ? (
        <p className="text-sm leading-relaxed text-muted-foreground">
          On iPhone, tap Share, then Add to Home Screen. Bills opens with its icon, full screen.
        </p>
      ) : null}
    </div>
  );
}
