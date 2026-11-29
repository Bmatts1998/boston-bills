"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4">
      <h1 className="text-3xl font-semibold tracking-tight">Bills didn’t load</h1>
      <p className="mt-3 text-lg text-muted-foreground">
        Check the connection and try again.
      </p>
      <button
        type="button"
        onClick={reset}
        className="mt-6 h-12 rounded-lg bg-primary px-4 text-base font-medium text-primary-foreground"
      >
        Try again
      </button>
    </main>
  );
}
