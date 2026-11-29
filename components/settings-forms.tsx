"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CopyLink } from "@/components/copy-link";
import { CodeForm } from "@/components/auth-form";
import { changePasswordAction, createInviteAction, requestEmailCodeAction } from "@/app/(app)/actions";
import type { ActionState } from "@/lib/errors";

const empty: ActionState = {};

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePasswordAction, empty);
  return (
    <form action={action} className="flex flex-col gap-3">
      <Field label="Current password" name="current" autoComplete="current-password" />
      <Field label="New password" name="next" autoComplete="new-password" />
      <Field label="Confirm new password" name="confirm" autoComplete="new-password" />
      {state.error ? (
        <p role="alert" className="text-base text-destructive">
          {state.error}
        </p>
      ) : null}
      {state.ok ? <p className="text-base text-primary">{state.ok}</p> : null}
      <Button type="submit" variant="secondary" className="h-12 text-base" disabled={pending}>
        {pending ? "Saving…" : "Change password"}
      </Button>
    </form>
  );
}

function Field({
  label,
  name,
  autoComplete,
  type = "password",
  defaultValue,
}: {
  label: string;
  name: string;
  autoComplete: string;
  type?: string;
  defaultValue?: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={name} className="text-base">
        {label}
      </Label>
      <Input
        id={name}
        name={name}
        type={type}
        autoComplete={autoComplete}
        required
        defaultValue={defaultValue}
        className="text-base"
      />
    </div>
  );
}

export function InviteForm() {
  const [state, action, pending] = useActionState(createInviteAction, empty);
  return (
    <div className="flex flex-col gap-3">
      <form action={action} className="flex flex-col gap-3">
        <fieldset className="flex flex-col gap-2">
          <legend className="text-base font-medium">Invite type</legend>
          <label className="flex items-start gap-3 text-base">
            <input type="radio" name="kind" value="viewer" defaultChecked className="mt-1 size-5" />
            <span>
              <strong className="font-medium">Viewer</strong>
              <span className="block text-sm text-muted-foreground">
                They can view your bills after you allow it. They never see net worth, and they
                don’t get their own budget.
              </span>
            </span>
          </label>
          <label className="flex items-start gap-3 text-base">
            <input type="radio" name="kind" value="family" className="mt-1 size-5" />
            <span>
              <strong className="font-medium">Family member</strong>
              <span className="block text-sm text-muted-foreground">
                They create their own separate account for bills and net worth. They can’t see
                yours.
              </span>
            </span>
          </label>
        </fieldset>
        <Button type="submit" className="h-14 w-full text-base" disabled={pending}>
          {pending ? "Creating…" : "Create invite link"}
        </Button>
      </form>
      {state.error ? (
        <p role="alert" className="text-base text-destructive">
          {state.error}
        </p>
      ) : null}
      {state.inviteUrl ? (
        <CopyLink url={state.inviteUrl} expiresLabel={state.expiresLabel ?? "in 7 days"} />
      ) : null}
    </div>
  );
}

export function EmailForm({
  email,
  verified,
}: {
  email: string | null;
  verified: boolean;
}) {
  const [state, action, pending] = useActionState(requestEmailCodeAction, empty);
  if (state.needsCode) {
    return (
      <CodeForm
        emailMasked={state.emailMasked ?? "your email"}
        purpose="verify_email"
        notice={state.ok}
      />
    );
  }
  return (
    <form action={action} className="flex flex-col gap-3">
      <Field
        label={email ? "Email" : "Add your email"}
        name="email"
        autoComplete="email"
        type="email"
        defaultValue={email ?? ""}
      />
      {state.error ? (
        <p role="alert" className="text-base text-destructive">
          {state.error}
        </p>
      ) : null}
      {state.ok ? <p className="text-base text-primary">{state.ok}</p> : null}
      <Button type="submit" variant="secondary" className="h-12 text-base" disabled={pending}>
        {pending ? "Sending…" : verified ? "Change and send a code" : "Send verification code"}
      </Button>
    </form>
  );
}
