"use client";

import { useEffect } from "react";

type Props = { error: unknown; retry: () => void };

/** Next.js shows this instead of a blank page if our own code breaks. */
export default function ErrorPage({ error, retry }: Props) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main>
      <h1>Something went wrong</h1>
      <p>The page couldn&apos;t be shown. Your saved results are still there.</p>
      <button type="button" onClick={() => retry()}>
        Try again
      </button>
    </main>
  );
}
