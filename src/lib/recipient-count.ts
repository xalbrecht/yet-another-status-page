import type { Payload, PayloadRequest, Where } from 'payload'
import { resolveAudience, type Audience } from '@/lib/audience'
import { deliverableSubscribersWhere, groupsForDelivery, notificationRecipientsWhere } from '@/lib/subscriber-filter'

type Draft = Audience & { id?: number | string; channel?: string | null; relatedIncident?: unknown; relatedMaintenance?: unknown }

const idOf = (value: unknown): string => (value === null || value === undefined ? '' : String(typeof value === 'object' ? (value as { id: unknown }).id : value))

/** Zwischenspeicher einer Anfrage: Gruppen je Bezugsobjekt und Zahlen je Kanal und Gruppenwahl. */
function memo(req: PayloadRequest): Map<string, Promise<unknown>> {
  const context = req.context as Record<string, unknown>
  if (!(context.recipientCountMemo instanceof Map)) context.recipientCountMemo = new Map<string, Promise<unknown>>()
  return context.recipientCountMemo as Map<string, Promise<unknown>>
}

function once<T>(cache: Map<string, Promise<unknown>>, key: string, load: () => Promise<T>): Promise<T> {
  if (!cache.has(key)) cache.set(key, load())
  return cache.get(key) as Promise<T>
}

/**
 * Die gespeicherte Empfängerwahl eines Entwurfs, an Feldrechten und Hooks vorbei: Wer einzelne Abonnenten nicht sehen
 * darf, bekommt trotzdem die richtige Zahl. Nur aufrufen, wenn der Zugriff auf den Entwurf schon geprüft ist.
 */
export async function storedAudience(payload: Payload, id: number | string, req?: PayloadRequest): Promise<Audience> {
  return ((await payload.db.findOne({ collection: 'notifications', where: { id: { equals: id } }, req })) ?? {}) as Audience
}

/**
 * Geschätzte Empfängerzahl eines Entwurfs: die Abonnenten, die der Versand erreichen würde.
 *
 * Eine Liste mit mehreren Entwürfen ruft den Hook je Entwurf auf. Innerhalb einer Anfrage (`req.context`) wird deshalb
 * jedes Bezugsobjekt nur einmal gelesen und jede Kombination aus Kanal und Gruppenwahl nur einmal gezählt.
 */
export async function estimateRecipients(payload: Payload, draft: Draft, req: PayloadRequest): Promise<number> {
  const cache = memo(req)
  const channel = draft.channel || 'both'
  let where: (type: 'email' | 'sms') => Promise<Where | null>
  let key: string
  if (draft.audience === 'selected') {
    const chosen = resolveAudience(draft.id === undefined ? draft : await storedAudience(payload, draft.id, req))
    where = (type) => notificationRecipientsWhere(payload, chosen, type, req)
    key = `selected:${[...chosen.audienceGroups].sort((a, b) => a - b).join(',')}|${[...chosen.audienceSubscribers].sort((a, b) => a - b).join(',')}`
  } else {
    const groups = await once(cache, `groups:${idOf(draft.relatedIncident)}:${idOf(draft.relatedMaintenance)}`, () => groupsForDelivery(payload, draft, req))
    where = async (type) => deliverableSubscribersWhere(type, groups)
    key = [...new Set(groups)].sort((a, b) => a - b).join(',')
  }
  const countOf = async (type: 'email' | 'sms') =>
    once(cache, `count:${type}:${key}`, async () => {
      const condition = await where(type)
      return condition ? (await payload.count({ collection: 'subscribers', where: condition, req })).totalDocs : 0
    })
  let count = 0
  if (channel === 'email' || channel === 'both') count += await countOf('email')
  if (channel === 'sms' || channel === 'both') count += await countOf('sms')
  return count
}
