"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import type { ActionState } from "@/lib/errors";
import { togglePaidAction } from "@/app/(app)/actions";

const empty: ActionState = {};

export function MarkPaidButton({ billId, paid }: { billId: string; paid: boolean }) {
  const [state, action, pending] = useActionState(togglePaidAction, empty);
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="billId" value={billId} />
      <input type="hidden" name="intent" value={paid ? "undo" : "pay"} />
      <Button
        type="submit"
        variant={paid ? "outline" : "secondary"}
        className="h-12 w-full text-base"
        disabled={pending}
      >
        {pending ? "Saving…" : paid ? "Undo paid" : "Mark paid"}
      </Button>
      {state.error ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
