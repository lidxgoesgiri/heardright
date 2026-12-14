import { cn } from "@/lib/utils";

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-baseline tracking-tight text-ink select-none", className)}>
      <span className="font-serif italic text-[1.35em] leading-none">Heard</span>
      <span className="font-mono font-medium text-[0.95em] leading-none">Right</span>
    </span>
  );
}
