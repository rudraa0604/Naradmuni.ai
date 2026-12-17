"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { SearchBox } from "@/components/SearchBox";

export default function NotFoundPage() {
  const router = useRouter();

  return (
    <main className="mx-auto flex max-w-xl flex-col items-center px-4 py-20 text-center">
      <p className="text-sm font-semibold text-[#047857]">404</p>
      <h1 className="mt-2 text-3xl font-bold text-[#0F172A]">Page not found</h1>
      <p className="mt-2 text-sm text-[#475569]">
        The page you are looking for does not exist. Search for an Indian share
        below or return home.
      </p>

      <div className="mt-6 w-full text-left">
        <SearchBox
          onSelectSymbol={(sym) =>
            router.push(`/search?symbol=${encodeURIComponent(sym)}`)
          }
        />
      </div>

      <Link
        href="/"
        className="mt-6 inline-flex h-11 items-center rounded-xl border border-[#DCE5EF] bg-white/85 backdrop-blur-md shadow-sm px-5 text-sm font-medium text-[#0F172A] hover:border-[#047857]"
      >
        Go home
      </Link>
    </main>
  );
}
