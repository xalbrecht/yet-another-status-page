import type { ShortCodeAction } from '@/lib/short-code'

/** Aufbereitung des Kürzel-Protokolls für die Oberfläche (Issue #421). Reine Funktionen, auch für Client-Komponenten. */
export type HistoryEntry = {
  id: number
  code: string
  action: ShortCodeAction
  serviceId: number | null
  serviceName: string
  userName: string
  createdAt: string
}

export type HistoryLine = { id: number; createdAt: string; userName: string; serviceName: string; from: string | null; to: string | null; released: boolean }

// Ein Wechsel schreibt „entfernt“ und „vergeben“ in einer Transaktion, die Zeitstempel liegen Millisekunden auseinander
const SAME_CHANGE_MS = 2000

const sameChange = (assigned: HistoryEntry, removed: HistoryEntry): boolean =>
  assigned.action === 'assigned' &&
  removed.action === 'removed' &&
  assigned.serviceId === removed.serviceId &&
  assigned.userName === removed.userName &&
  Math.abs(Date.parse(assigned.createdAt) - Date.parse(removed.createdAt)) <= SAME_CHANGE_MS

/** `entries` neueste zuerst. Aus „entfernt ALT“ und „vergeben NEU“ eines Vorgangs wird eine Zeile ALT → NEU. */
export function historyLines(entries: readonly HistoryEntry[]): HistoryLine[] {
  const lines: HistoryLine[] = []
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]
    const next = entries[i + 1]
    const base = { id: entry.id, createdAt: entry.createdAt, userName: entry.userName, serviceName: entry.serviceName, released: entry.action === 'released' }
    if (next && sameChange(entry, next)) {
      lines.push({ ...base, from: next.code, to: entry.code })
      i++
    } else if (entry.action === 'assigned') lines.push({ ...base, from: null, to: entry.code })
    else lines.push({ ...base, from: entry.code, to: null })
  }
  return lines
}

export type CodeOverview = { code: string; holder: string | null; released: boolean; lastService: string; deleted: boolean; lines: HistoryLine[] }

/** Ein Eintrag je Kürzel, nach Kürzel sortiert. `services` sind alle vorhandenen Dienste. */
export function codeOverview(
  entries: readonly HistoryEntry[],
  services: ReadonlyArray<{ id: number; name: string; shortCode?: string | null }>,
): CodeOverview[] {
  const byCode = new Map<string, HistoryEntry[]>()
  for (const entry of [...entries].sort((a, b) => b.id - a.id)) {
    const list = byCode.get(entry.code)
    if (list) list.push(entry)
    else byCode.set(entry.code, [entry])
  }
  return [...byCode.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, rows]) => {
      const holder = services.find((service) => service.shortCode === code)
      const last = rows.find((row) => row.serviceId !== null)
      const released = rows[0].action === 'released'
      return {
        code,
        holder: holder?.name ?? null,
        released,
        lastService: last?.serviceName ?? '',
        deleted: !holder && last !== undefined && !services.some((service) => service.id === last.serviceId),
        lines: rows.map((row) => ({ id: row.id, createdAt: row.createdAt, userName: row.userName, serviceName: row.serviceName, released: row.action === 'released', from: row.action === 'assigned' ? null : row.code, to: row.action === 'assigned' ? row.code : null })),
      }
    })
}
