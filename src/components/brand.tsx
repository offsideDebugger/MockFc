import Link from "next/link";
import { FlaskConical } from "lucide-react";
import { cn } from "@/lib/utils";

export function Brand({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <Link
      href="/"
      className={cn("group inline-flex items-center gap-2.5 rounded-md", className)}
      aria-label="CMAT Mock Lab home"
    >
      <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-white">
        <FlaskConical className="h-4 w-4" strokeWidth={1.8} aria-hidden />
      </span>
      <span className="flex flex-col leading-none">
        <span className="text-[15px] font-semibold tracking-tight text-zinc-900">CMAT Mock Lab</span>
        {!compact ? <span className="mt-1 text-[10px] uppercase tracking-[0.16em] text-zinc-400">Exam practice</span> : null}
      </span>
    </Link>
  );
}
