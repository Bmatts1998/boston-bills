"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Briefcase, CreditCard, Landmark, Receipt, Settings } from "lucide-react";
import { cn } from "cn";

export function Nav({
  showNetWorth,
  showBusiness,
  showCards,
}: {
  showNetWorth: boolean;
  showBusiness: boolean;
  showCards: boolean;
}) {
  const pathname = usePathname();
  const bills =
    pathname === "/" || pathname.startsWith("/bills") || pathname.startsWith("/history");
  const business = pathname.startsWith("/business");
  const cards = pathname.startsWith("/cards");
  const net = pathname.startsWith("/net-worth");
  const settings = pathname.startsWith("/settings");

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 backdrop-blur"
    >
      <div className="mx-auto flex max-w-md pb-[env(safe-area-inset-bottom)]">
        <Tab href="/" active={bills} label="Bills" icon={<Receipt aria-hidden />} />
        {showBusiness ? (
          <Tab
            href="/business"
            active={business}
            label="Business"
            icon={<Briefcase aria-hidden />}
          />
        ) : null}
        {showCards ? (
          <Tab href="/cards" active={cards} label="Cards" icon={<CreditCard aria-hidden />} />
        ) : null}
        {showNetWorth ? (
          <Tab
            href="/net-worth"
            active={net}
            label="Net worth"
            icon={<Landmark aria-hidden />}
          />
        ) : null}
        <Tab
          href="/settings"
          active={settings}
          label="Settings"
          icon={<Settings aria-hidden />}
        />
      </div>
    </nav>
  );
}

function Tab({
  href,
  active,
  label,
  icon,
}: {
  href: string;
  active: boolean;
  label: string;
  icon: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-sm font-medium",
        active ? "text-primary" : "text-muted-foreground",
      )}
    >
      {icon}
      {label}
    </Link>
  );
}
