"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ActionState } from "@/lib/errors";

const empty: ActionState = {};

export function AuthForm({
  action,
  mode,
  token,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  mode: "login" | "setup" | "invite";
  token?: string;
}) {
  const [state, formAction, pending] = useActionState(action, empty);
  return (
    <form action={formAction} className="mt-8 flex flex-col gap-4">
      {token ? <input type="hidden" name="token" value={token} /> : null}
      {mode !== "setup" ? (
        <Field label={mode === "login" ? "Name" : "Your name"}>
          <Input
            name="name"
            autoComplete="username"
            autoCapitalize="words"
            required
            className="text-base"
          />
        </Field>
      ) : null}
      <Field label="Password">
        <Input
          name="password"
          type="password"
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          required
          minLength={mode === "login" ? undefined : 10}
          className="text-base"
        />
      </Field>
      {mode !== "login" ? (
        <Field label="Confirm password">
          <Input
            name="confirm"
            type="password"
            autoComplete="new-password"
            required
            minLength={10}
            className="text-base"
          />
        </Field>
      ) : null}
      {state.error ? (
        <p role="alert" className="text-base text-destructive">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" className="mt-2 h-14 text-base" disabled={pending}>
        {pending
          ? "Saving…"
          : mode === "login"
            ? "Log in"
            : mode === "setup"
              ? "Save password"
              : "Create login"}
      </Button>
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <Label className="text-base">{label}</Label>
      {children}
    </div>
  );
}
