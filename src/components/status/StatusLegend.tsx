"use client";

import { useId, useState } from "react";
import { CheckCircle2, AlertTriangle, AlertCircle, XCircle, Wrench } from "lucide-react";
import { useTranslation } from '@/lib/i18n/client'
import type { LegendVariant } from '@/lib/legend'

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

/**
 * Legende der Störungsstufen (Issue #349). Darstellungen:
 * - card: Karte mit allen Stufen und Erklärung, zwei Spalten ab sm
 * - compact: Zeile mit den Namen, die Erklärung klappt per Knopf auf
 * - side: einspaltige Box für die rechte Spalte der Startseite mit Lagebild
 */
export function StatusLegend({ variant = 'card' }: { variant?: LegendVariant }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const panelId = useId();

  const item = (it: (typeof legendItems)[number]) => {
    const Icon = it.icon;
    return (
      <li key={it.labelKey} className="flex items-start gap-2 min-w-0">
        <Icon className={`mt-0.5 h-4 w-4 flex-shrink-0 ${it.colorClass}`} aria-hidden="true" />
        <span className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{t(it.labelKey)}</span>
          {it.hintKey && <> – {t(it.hintKey)}</>}
        </span>
      </li>
    );
  };

  if (variant === 'compact') {
    return (
      <section aria-label={t('legend.title')} data-testid="status-legend" data-variant="compact" className="rounded-lg border border-border bg-card px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <ul className="flex flex-1 flex-wrap gap-x-5 gap-y-1.5 list-none p-0 m-0">
            {legendItems.map((it) => {
              const Icon = it.icon;
              return (
                <li key={it.labelKey} className="flex items-center gap-1.5">
                  <Icon className={`h-4 w-4 flex-shrink-0 ${it.colorClass}`} aria-hidden="true" />
                  <span className="text-xs font-medium text-foreground">{t(it.labelKey)}</span>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((o) => !o)}
            className="min-h-11 rounded-md border border-border bg-muted px-3 text-xs font-semibold text-foreground hover:bg-muted/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            {open ? t('legend.hide') : t('legend.show')}
          </button>
        </div>
        <ul
          id={panelId}
          hidden={!open}
          className="mt-3 grid grid-cols-1 gap-y-2 border-t border-border pt-3 sm:grid-cols-2 sm:gap-x-8 list-none p-0 m-0 [&[hidden]]:hidden"
        >
          {legendItems.filter((it) => it.hintKey).map(item)}
        </ul>
      </section>
    );
  }

  const side = variant === 'side';
  return (
    <section aria-label={t('legend.title')} data-testid="status-legend" data-variant={variant} className="rounded-lg border border-border bg-card px-4 py-3.5">
      <h2 className="mb-2.5 text-sm font-semibold text-foreground">{t('legend.title')}</h2>
      <ul className={side ? "flex flex-col gap-2.5 list-none p-0 m-0" : "grid grid-cols-1 gap-y-2 sm:grid-cols-2 sm:gap-x-8 list-none p-0 m-0"}>
        {legendItems.map(item)}
      </ul>
    </section>
  );
}
