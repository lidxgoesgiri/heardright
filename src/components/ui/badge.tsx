import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium leading-5 transition-colors duration-[160ms]",
  {
    variants: {
      variant: {
        default: "border-border-subtle bg-surface text-ink",
        muted: "border-border-subtle bg-canvas text-ink-muted",
        pencil: "border-pencil/35 bg-pencil-tint text-ink",
        heardRight: "border-heard-right/35 bg-heard-right-tint text-ink",
        caution: "border-caution/40 bg-caution-tint text-ink",
        ink: "border-ink bg-ink text-canvas",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
