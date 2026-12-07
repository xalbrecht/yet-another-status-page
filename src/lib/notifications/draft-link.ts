/** Ziel des Hinweises im Formular einer Störung oder Wartung: führt zu den offenen Entwürfen der Benachrichtigung. */

export type DraftOwner = 'incidents' | 'maintenances'

/** Feld der Sammlung `notifications`, das auf die Störung bzw. Wartung verweist. */
export function relationField(owner: DraftOwner): 'relatedIncident' | 'relatedMaintenance' {
  return owner === 'incidents' ? 'relatedIncident' : 'relatedMaintenance'
}

/** Abfrage der Entwürfe zu einem Datensatz (Standard-Schnittstelle von Payload). */
export function draftQueryUrl(owner: DraftOwner, id: string | number): string {
  const field = relationField(owner)
  return `/api/notifications?where[${field}][equals]=${encodeURIComponent(String(id))}&where[status][equals]=draft&depth=0&limit=50&select[id]=true`
}

/** Liste der Entwürfe zu einem Datensatz, wie die Abschlussseite des Assistenten sie öffnet. */
export function draftListUrl(owner: DraftOwner, id: string | number): string {
  return `/admin/collections/notifications?where[${relationField(owner)}][equals]=${encodeURIComponent(String(id))}&where[status][equals]=draft`
}

/** Ein Entwurf: direkt in den Entwurf. Mehrere: in die gefilterte Liste. Keiner: kein Link. */
export function draftTarget(owner: DraftOwner, id: string | number, draftIds: Array<string | number>): string | null {
  if (draftIds.length === 0) return null
  if (draftIds.length === 1) return `/admin/collections/notifications/${encodeURIComponent(String(draftIds[0]))}`
  return draftListUrl(owner, id)
}
