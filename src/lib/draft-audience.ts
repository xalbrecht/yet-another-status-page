import type { Payload, PayloadRequest } from 'payload'
import { resolveAudience, type Audience, type ResolvedAudience } from '@/lib/audience'

/**
 * Empfängerwahl für einen neuen Benachrichtigungsentwurf (#442), aus der gespeicherten Störung oder Wartung. Liest mit
 * vollen Rechten: Im Dokument eines Hooks fehlen die Felder, die der Benutzer nicht sehen darf (einzelne Abonnenten).
 * Mit `req` in dessen Transaktion.
 */
export async function draftAudience(
  payload: Payload,
  collection: 'incidents' | 'maintenances',
  id: number | string,
  req?: PayloadRequest,
): Promise<ResolvedAudience> {
  const stored = await payload.findByID({ collection, id, depth: 0, overrideAccess: true, req })
  return resolveAudience(stored as Audience)
}
