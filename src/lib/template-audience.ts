import type { Payload, TypedUser } from 'payload'
import { allowRequest } from '@/lib/access'
import { resolveAudience, type Audience, type AudienceInput } from '@/lib/audience'
import { can } from '@/lib/rights'
import { matrixFor } from '@/lib/rights-store'
import type { RoleUser } from '@/lib/roles'
import type { TemplateKind } from '@/lib/message-templates'

export type PreparedAudience =
  | { ok: false; fields: string[] }
  | {
      ok: true
      data: { audience?: 'selected'; audienceGroups?: number[]; audienceSubscribers?: number[] }
      /** Für `addTemplateIndividuals`: Einzelne der Vorlage, die der Benutzer selbst nicht setzen darf */
      context: { templateAudienceSubscribers?: number[] }
    }

/**
 * Empfängerwahl der geführten Seiten vor dem Anlegen (#443). Ohne Recht auf Abonnenten zählen keine einzeln Geschickten,
 * sondern die der genannten Vorlage. Liest die Vorlage mit vollen Rechten: nur nach bestandener Rechteprüfung der Route aufrufen.
 */
export async function prepareAudience(payload: Payload, user: TypedUser | null, kind: TemplateKind, input: AudienceInput): Promise<PreparedAudience> {
  if (input.audience !== 'selected') return { ok: true, data: {}, context: {} }
  const groups = input.audienceGroups ?? []
  const exists = async (collection: 'subscriber-groups' | 'subscribers', ids: number[]) =>
    ids.length === 0 || (await payload.count({ collection, where: { id: { in: ids } }, overrideAccess: true })).totalDocs === ids.length
  if (!(await exists('subscriber-groups', groups))) return { ok: false, fields: ['audienceGroups'] }

  const canPick = allowRequest(user) || can(user as RoleUser, 'subscribers.manage', await matrixFor({ payload }))
  let individuals = input.audienceSubscribers ?? []
  if (canPick) {
    if (!(await exists('subscribers', individuals))) return { ok: false, fields: ['audienceSubscribers'] }
  } else {
    individuals = []
    if (input.templateId !== undefined) {
      const { docs } = await payload.find({ collection: 'message-templates', where: { and: [{ id: { equals: input.templateId } }, { kind: { equals: kind } }] }, depth: 0, limit: 1, overrideAccess: true })
      // Die Vorschau hat die Einzelnen der Vorlage genannt: Fehlt sie inzwischen, nicht stillschweigend ohne sie anlegen
      if (!docs[0]) return { ok: false, fields: ['templateId'] }
      individuals = resolveAudience(docs[0] as Audience).audienceSubscribers
    }
  }
  if (groups.length === 0 && individuals.length === 0) return { ok: false, fields: ['audienceGroups'] }
  return {
    ok: true,
    data: { audience: 'selected', audienceGroups: groups, ...(canPick ? { audienceSubscribers: individuals } : {}) },
    context: canPick ? {} : { templateAudienceSubscribers: individuals },
  }
}
