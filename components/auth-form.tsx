"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { resendCodeAction, verifyCodeAction } from "@/app/(public)/actions";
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
  if (state.needsCode) {
    return (
      <CodeForm
        emailMasked={state.emailMasked ?? "your email"}
        purpose={state.purpose ?? (mode === "invite" ? "signup" : "login")}
        trustOption={mode === "login" || state.purpose === "login"}
        notice={state.ok}
      />
    );
  }
  return (
    <form action={formAction} className="mt-8 flex flex-col gap-4">
      {token ? <input type="hidden" name="token" value={token} /> : null}
      {mode !== "setup" ? (
        <Field label={mode === "login" ? "Name or email" : "Your name"}>
          <Input
            name="name"
            autoComplete="username"
            autoCapitalize={mode === "login" ? "none" : "words"}
            required
            className="text-base"
          />
        </Field>
      ) : null}
      {mode === "invite" ? (
        <Field label="Email">
          <Input
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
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

export function CodeForm({
  emailMasked,
  purpose,
  trustOption,
  notice,
}: {
  emailMasked: string;
  purpose: "signup" | "login" | "verify_email";
  trustOption?: boolean;
  notice?: string;
}) {
  const [state, formAction, pending] = useActionState(verifyCodeAction, empty);
  const [resendState, resendAction, resending] = useActionState(resendCodeAction, empty);
  const error = state.error || resendState.error;
  const ok = state.ok || resendState.ok || notice;
  return (
    <div className="mt-8 flex flex-col gap-4">
      <p className="text-base text-muted-foreground">
        Enter the 6-digit code we sent to {emailMasked}. It expires in 10 minutes.
      </p>
      <form action={formAction} className="flex flex-col gap-4">
        <Field label="Verification code">
          <Input
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            pattern="[0-9]{6}"
            maxLength={6}
            className="text-base tracking-[0.3em]"
          />
        </Field>
        {trustOption ? (
          <label className="flex items-start gap-3 text-base">
            <input type="checkbox" name="trust" className="mt-1 size-5" />
            <span>Trust this device for 30 days</span>
          </label>
        ) : null}
        {error ? (
          <p role="alert" className="text-base text-destructive">
            {error}
          </p>
        ) : null}
        {ok && !error ? <p className="text-base text-primary">{ok}</p> : null}
        <Button type="submit" className="mt-2 h-14 text-base" disabled={pending}>
          {pending ? "Checking…" : purpose === "signup" ? "Verify and continue" : "Verify code"}
        </Button>
      </form>
      <form action={resendAction}>
        <Button type="submit" variant="ghost" className="h-12 text-base" disabled={resending}>
          {resending ? "Sending…" : "Send a new code"}
        </Button>
      </form>
    </div>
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
