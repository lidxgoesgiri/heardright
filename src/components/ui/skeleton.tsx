import { cn } from "@/lib/utils";

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden="true" className={cn("hr-shimmer-bar rounded-[6px] bg-border-subtle/60", className)} {...props} />;
}

export { Skeleton };
