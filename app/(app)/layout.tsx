import { Nav } from "@/components/nav";
import { canManageBudget } from "@/lib/auth";
import { requireUser } from "@/lib/current-user";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <>
      <div className="mx-auto w-full max-w-md px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-28">
        {children}
      </div>
      <Nav showNetWorth={canManageBudget(user)} showBusiness={user.role === "owner"} showCards={canManageBudget(user)} />
    </>
  );
}
