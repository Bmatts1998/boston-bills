"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CopyLink } from "@/components/copy-link";
import { changePasswordAction, createInviteAction } from "@/app/(app)/actions";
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
}: {
  label: string;
  name: string;
  autoComplete: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={name} className="text-base">
        {label}
      </Label>
      <Input
        id={name}
        name={name}
        type="password"
        autoComplete={autoComplete}
        required
        className="text-base"
      />
    </div>
  );
}

export function InviteForm() {
  const [state, action, pending] = useActionState(createInviteAction, empty);
  return (
    <div className="flex flex-col gap-3">
      <form action={action}>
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
