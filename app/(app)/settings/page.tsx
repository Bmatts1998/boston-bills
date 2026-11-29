import { logoutAction, accessAction, revokeInviteAction } from "@/app/(app)/actions";
import { InviteForm, PasswordForm } from "@/components/settings-forms";
import { SubmitButton } from "@/components/submit-button";
import { requireUser } from "@/lib/current-user";
import { formatWhen } from "@/lib/dates";
import { listMembers, listOpenInvites } from "@/lib/invites";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await requireUser();
  const owner = user.role === "owner";
  const invites = owner ? await listOpenInvites(user) : [];
  const members = owner ? await listMembers(user) : [];

  return (
    <div className="flex flex-col gap-8 pt-2">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-lg">{user.displayName}</p>
        <p className="text-sm text-muted-foreground">
          {owner ? "Owner" : user.canViewBills ? "Can view bills" : "No access to bills yet"}
        </p>
      </header>

      {owner ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">Invite someone</h2>
          <p className="text-base text-muted-foreground">
            A link works once, expires in 7 days, and you can revoke it. They can’t see bills
            until you allow it, and they never see net worth.
          </p>
          <InviteForm />
          {invites.length > 0 ? (
            <ul className="flex flex-col gap-3">
              {invites.map((invite) => (
                <li key={invite.id} className="rounded-2xl border border-border bg-card p-4">
                  <p className="text-base">Created {formatWhen(invite.createdAt)}</p>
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
                    {member.canViewBills ? "Can view bills" : "Can’t see bills"}
                  </p>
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
