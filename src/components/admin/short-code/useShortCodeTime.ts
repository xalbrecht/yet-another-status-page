'use client'

import { useEffect, useState } from 'react'
import { DEFAULT_DATETIME_CONFIG, resolveDateTimeConfig, safeLocale, safeTimeZone, type DateTimeConfig } from '@/lib/datetime'

/** Zeitangaben in Sprache und Zeitzone der Installation. */
export function useShortCodeTime(): (iso: string) => string {
  const [config, setConfig] = useState<DateTimeConfig>(DEFAULT_DATETIME_CONFIG)
  useEffect(() => {
    let cancelled = false
    fetch('/api/globals/settings')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) setConfig(resolveDateTimeConfig(data))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])
  return (iso) =>
    new Intl.DateTimeFormat(safeLocale(config.locale), { dateStyle: 'short', timeStyle: 'short', timeZone: safeTimeZone(config.timezone) }).format(new Date(iso))
}
