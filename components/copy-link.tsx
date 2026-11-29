"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function CopyLink({ url, expiresLabel }: { url: string; expiresLabel: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
      <p className="text-base font-medium">Invite link, shown once</p>
      <p className="text-sm text-muted-foreground">
        Works one time and expires {expiresLabel}. If you lose it, revoke it and make another.
      </p>
      <Input
        readOnly
        value={url}
        aria-label="Invite link"
        className="text-base"
        onFocus={(event) => event.currentTarget.select()}
      />
      <Button
        type="button"
        className="h-12 text-base"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
          } catch {
            setCopied(false);
          }
        }}
      >
        {copied ? "Copied" : "Copy link"}
      </Button>
    </div>
  );
}
