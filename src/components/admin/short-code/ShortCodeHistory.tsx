'use client'

import React from 'react'
import { useAdminText } from '@/lib/i18n/admin-client'
import type { HistoryLine } from '@/lib/short-code-history'

/**
 * Verlauf am Dienst: Zeit · Person · ALT → NEU. In der Liste je Kürzel (`perCode`) stehen nur die Zeilen dieses Kürzels,
 * deshalb „Vergeben“ oder „Entfernt“ und der Dienst.
 */
export function ShortCodeHistory(props: { lines: HistoryLine[]; formatTime: (iso: string) => string; perCode?: boolean }) {
  const ta = useAdminText()
  if (props.lines.length === 0) return null
  const change = (line: HistoryLine) => {
    if (line.released) return `${line.from} · ${ta('Released')}`
    // Wörtliche Aufrufe: nur sie landen im Wörterbuch des Browsers (`scripts/admin-client-keys.ts`)
    if (props.perCode) return line.to ? ta('Assigned') : ta('Removed')
    return `${line.from ?? ta('(empty)')} → ${line.to ?? ta('(empty)')}`
  }
  return (
    <ul className="short-code__history">
      {props.lines.map((line) => (
        <li key={line.id}>
          {[
            props.formatTime(line.createdAt),
            line.userName,
            change(line),
            props.perCode ? line.serviceName : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </li>
      ))}
    </ul>
  )
}
