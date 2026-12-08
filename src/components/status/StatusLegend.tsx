"use client";

import { CheckCircle2, AlertTriangle, AlertCircle, XCircle, Wrench } from "lucide-react";
import { useTranslation } from '@/lib/i18n/client'

/** Die drei Störungsstufen tragen eine Erklärung, Betriebsbereit und Wartung nur den Namen. */
const legendItems: {
  icon: typeof CheckCircle2;
  labelKey: "status.operational" | "status.maintenance" | "status.degraded" | "status.partial" | "status.major";
  hintKey?: "status.degradedHint" | "status.partialHint" | "status.majorHint";
  colorClass: string;
}[] = [
  { icon: CheckCircle2, labelKey: "status.operational", colorClass: "text-status-operational" },
  { icon: Wrench, labelKey: "status.maintenance", colorClass: "text-status-maintenance" },
  { icon: AlertTriangle, labelKey: "status.degraded", hintKey: "status.degradedHint", colorClass: "text-status-degraded" },
  { icon: AlertCircle, labelKey: "status.partial", hintKey: "status.partialHint", colorClass: "text-status-partial" },
  { icon: XCircle, labelKey: "status.major", hintKey: "status.majorHint", colorClass: "text-status-major" },
];

export function StatusLegend() {
  const { t } = useTranslation();
  return (
    <ul className="grid grid-cols-1 gap-y-2 sm:grid-cols-2 sm:gap-x-8 list-none p-0 m-0">
      {legendItems.map((item) => {
        const Icon = item.icon;
        return (
          <li key={item.labelKey} className="flex items-start gap-2 min-w-0">
            <Icon className={`mt-0.5 h-4 w-4 flex-shrink-0 ${item.colorClass}`} />
            <span className="text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{t(item.labelKey)}</span>
              {item.hintKey && <> – {t(item.hintKey)}</>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
