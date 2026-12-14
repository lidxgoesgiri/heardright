"use client";

import { useApp } from "@/components/providers";
import { Badge } from "@/components/ui/badge";

export function SampleBadge({ label }: { label?: string }) {
  const { t } = useApp();
  return (
    <Badge variant="caution" className="font-mono text-xs">
      {label ?? t.report.sampleBadge}
    </Badge>
  );
}
