"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { SubmitButton } from "@/components/submit-button";

export function ConfirmDelete({
  action,
  hidden,
  trigger,
  title,
  description,
  confirmLabel,
}: {
  action: (formData: FormData) => Promise<void>;
  hidden: Record<string, string>;
  trigger: string;
  title: string;
  description: string;
  confirmLabel: string;
}) {
  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            className="h-12 justify-start px-0 text-base text-destructive hover:bg-transparent hover:text-destructive"
          />
        }
      >
        {trigger}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-lg">{title}</DialogTitle>
          <DialogDescription className="text-base leading-snug">
            {description}
          </DialogDescription>
        </DialogHeader>
        <form action={action} className="flex flex-col gap-2">
          {Object.entries(hidden).map(([key, value]) => (
            <input key={key} type="hidden" name={key} value={value} />
          ))}
          <SubmitButton
            variant="destructive"
            className="h-12 text-base"
            pendingLabel="Deleting…"
          >
            {confirmLabel}
          </SubmitButton>
          <DialogClose
            render={<Button type="button" variant="outline" className="h-12 text-base" />}
          >
            Keep it
          </DialogClose>
        </form>
      </DialogContent>
    </Dialog>
  );
}
