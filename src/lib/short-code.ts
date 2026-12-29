/**
 * Kürzel am Dienst (Issue #421): reine Regeln ohne Payload, damit sie ohne Datenbank prüfbar sind und auch
 * Client-Komponenten sie nutzen dürfen. Das Protokoll (`short-code-entries`) ist zugleich die Sperrliste.
 */

export const SHORT_CODE_PATTERN = /^[A-Z0-9]{4}$/

export type ShortCodeAction = 'assigned' | 'removed' | 'released'

export type ShortCodeRow = { id: number; code: string; service: number | null; action: ShortCodeAction }

export function isShortCode(value: unknown): value is string {
  return typeof value === 'string' && SHORT_CODE_PATTERN.test(value)
}

/** Jüngste Zeile zu einem Kürzel (höchste id) */
function latestRow(code: string, rows: readonly ShortCodeRow[]): ShortCodeRow | null {
  return rows.filter((row) => row.code === code).reduce<ShortCodeRow | null>((latest, row) => (latest && latest.id > row.id ? latest : row), null)
}

/** Ein Kürzel gehört dem Dienst, der es zuletzt hatte, bis es freigegeben wird. Für alle anderen ist es gesperrt. */
export function isBlockedFor(code: string, serviceId: number, rows: readonly ShortCodeRow[]): boolean {
  const latest = latestRow(code, rows)
  return latest !== null && latest.action !== 'released' && latest.service !== serviceId
}

/** Darf das Kürzel freigegeben werden? `holderId` ist der Dienst, der es gerade trägt. */
export function releaseVerdict(code: string, holderId: number | null, rows: readonly ShortCodeRow[]): 'ok' | 'held' | 'unknown' | 'already-released' {
  if (holderId !== null) return 'held'
  const latest = latestRow(code, rows)
  if (latest === null) return 'unknown'
  return latest.action === 'released' ? 'already-released' : 'ok'
}
