"use client";

import Link from "next/link";

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto flex max-w-lg flex-col items-center px-4 py-20 text-center">
      <h1 className="text-2xl font-bold text-[#0F172A]">Something went wrong</h1>
      <p className="mt-2 text-sm text-[#475569]">
        We hit an unexpected issue loading this view. Please try again.
      </p>
      <div className="mt-6 flex gap-3">
        <button
          type="button"
          onClick={() => reset()}
          className="h-11 rounded-xl bg-[#047857] px-5 text-sm font-semibold text-white hover:bg-[#065F46]"
        >
          Try again
        </button>
        <Link
          href="/"
          className="inline-flex h-11 items-center rounded-xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm px-5 text-sm font-medium text-[#0F172A]"
        >
          Go home
        </Link>
      </div>
    </main>
  );
}
