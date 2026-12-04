import Link from "next/link";
import { Plus } from "lucide-react";
import { Brand } from "./brand";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-zinc-200 bg-paper/95 backdrop-blur supports-[backdrop-filter]:bg-paper/85">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Brand />
        <nav className="flex items-center gap-1 sm:gap-3">
          <Link
            href="/"
            className="hidden rounded-md px-3 py-2 text-[13px] font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 sm:inline-flex"
          >
            Dashboard
          </Link>
          <Link
            href="/history"
            className="rounded-md px-3 py-2 text-[13px] font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
          >
            History
          </Link>
          <Link
            href="/create"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 text-[13px] font-medium text-white hover:bg-zinc-800"
          >
            <Plus className="h-4 w-4" aria-hidden />
            Create Mock
          </Link>
        </nav>
      </div>
    </header>
  );
}
