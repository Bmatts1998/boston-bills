import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4">
      <h1 className="text-3xl font-semibold tracking-tight">This page isn’t here</h1>
      <p className="mt-3 text-lg text-muted-foreground">
        The link is missing, expired, or not yours.
      </p>
      <Link href="/" className="mt-6 inline-flex h-12 items-center text-base font-medium text-primary">
        Go to Bills
      </Link>
    </main>
  );
}
