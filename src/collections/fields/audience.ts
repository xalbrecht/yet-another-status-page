import type { CollectionBeforeChangeHook, CollectionBeforeOperationHook, CollectionBeforeReadHook, Field, FieldAccess, Validate } from 'payload'
import { allowRequest, rightFieldAccess } from '@/lib/access'
import { audienceIsEmpty, resolveAudience, type Audience } from '@/lib/audience'
import { ta } from '@/lib/i18n/admin'
import { can, matrixOfUser } from '@/lib/rights'
import { matrixFor } from '@/lib/rights-store'
import { rolesOf, type RoleUser } from '@/lib/roles'

/** Die Wahl selbst liest und setzt, wer eine Rolle hat. Besucher erfahren nicht, wer benachrichtigt wird. */
export const audienceFieldAccess: FieldAccess = ({ req: { user } }) => allowRequest(user) || rolesOf(user as RoleUser).length > 0

/** Einzelne Abonnenten sind Adressen: nur mit dem Recht auf Abonnenten. */
const individualsAccess = rightFieldAccess('subscribers.manage')

/**
 * Eine Auswahl braucht mindestens eine Gruppe oder einen Abonnenten. Eigene Umstellungen der Anwendung (Wartung nach
 * Zeitplan) speichern trotzdem: Die Auswahl kann durch das Löschen der letzten Gruppe leer geworden sein, das darf den
 * Zeitplan nicht anhalten. Der Versand lehnt sie dann getrennt ab.
 */
export const validateAudience: Validate = (value, { siblingData, req }) => {
  const context = (req?.context ?? {}) as Record<string, unknown>
  if (context.skipNotificationCreation || context.skipAutoStatusUpdate) return true
  return audienceIsEmpty({ ...(siblingData as Audience), audience: value as Audience['audience'] })
    ? ta('Choose at least one group or subscriber, or notify all subscribers.')
    : true
}

/**
 * Merkt vor dem Sperren der Felder, ob einzelne Abonnenten gewählt sind: Wer sie nicht sehen darf, soll wenigstens
 * wissen, dass die Meldung zusätzlich an sie geht.
 */
export const markIndividuals: CollectionBeforeReadHook = ({ doc }) => ({
  ...doc,
  audienceHasIndividuals: resolveAudience(doc as Audience).audienceSubscribers.length > 0,
})

/**
 * Einzelne aus der Vorlage, die der Benutzer selbst nicht setzen darf (#443): Die Route der geführten Seiten legt sie in
 * `req.context`, weil das Feldrecht sie aus der Eingabe entfernen würde. Nur beim Anlegen.
 */
export const addTemplateIndividuals: CollectionBeforeChangeHook = ({ data, operation, req }) => {
  const added = req.context?.templateAudienceSubscribers as number[] | undefined
  if (operation !== 'create' || !added?.length || data.audience !== 'selected') return data
  return { ...data, audienceSubscribers: [...new Set([...resolveAudience(data as Audience).audienceSubscribers, ...added])] }
}

const duplicateSourceKey = (slug: string) => `duplicateSource:${slug}`

/**
 * Merkt beim Duplizieren die ID der Vorlage: Seit Payload 3.97 fehlen in `originalDoc` die ID und alle Felder, die der
 * Benutzer nicht lesen darf. Jedes Anlegen überschreibt den Wert, damit ein späteres im selben Request ihn nicht erbt.
 */
export const rememberDuplicateSource: CollectionBeforeOperationHook = ({ args, collection, operation, req }) => {
  if (operation === 'create') req.context[duplicateSourceKey(collection.slug)] = (args as { duplicateFromID?: number | string }).duplicateFromID
  return args
}

/**
 * Beim Duplizieren entfernt das Feldrecht die einzeln Gewählten aus der Kopie (#443). Ohne Recht auf Abonnenten werden
 * sie mit vollen Rechten aus der Vorlage gelesen. Ob der Benutzer die Vorlage lesen darf, hat Payload davor geprüft.
 */
export const keepIndividualsOnDuplicate: CollectionBeforeChangeHook = async ({ collection, data, operation, req }) => {
  const sourceId = req.context[duplicateSourceKey(collection.slug)] as number | string | undefined
  if (operation !== 'create' || data.audience !== 'selected' || sourceId === undefined) return data
  if (allowRequest(req.user) || can(req.user as RoleUser, 'subscribers.manage', await matrixFor(req))) return data
  const source = await req.payload.findByID({ collection: collection.slug, id: sourceId, depth: 0, overrideAccess: true, req })
  const individuals = resolveAudience(source as Audience).audienceSubscribers
  return individuals.length ? { ...data, audienceSubscribers: individuals } : data
}

const isSelected = (data: unknown) => (data as Audience | undefined)?.audience === 'selected'

/** „Benachrichtigen“: alle Abonnenten oder gewählte Gruppen und Einzelne. Dazu gehört `markIndividuals` als `beforeRead`. */
export function audienceFields(): Field[] {
  const access = { read: audienceFieldAccess, create: audienceFieldAccess, update: audienceFieldAccess }
  return [
    {
      name: 'audience',
      type: 'select',
      defaultValue: 'all',
      label: ta('Notify'),
      options: [
        { label: ta('All subscribers'), value: 'all' },
        { label: ta('Selected groups and subscribers'), value: 'selected' },
      ],
      access,
      validate: validateAudience,
      admin: { isClearable: false },
    },
    {
      name: 'audienceGroups',
      type: 'relationship',
      relationTo: 'subscriber-groups',
      hasMany: true,
      label: ta('Subscriber groups'),
      access,
      admin: { condition: isSelected, description: ta('Every subscriber in these groups who may receive notifications') },
    },
    {
      name: 'audienceSubscribers',
      type: 'relationship',
      relationTo: 'subscribers',
      hasMany: true,
      label: ta('Individual subscribers'),
      access: { read: individualsAccess, create: individualsAccess, update: individualsAccess },
      admin: { condition: isSelected, description: ta('In addition to the groups. A subscriber chosen twice gets one message') },
    },
    {
      name: 'audienceHasIndividuals',
      type: 'checkbox',
      virtual: true,
      label: ta('Individual subscribers are also selected'),
      access: { read: audienceFieldAccess },
      admin: {
        readOnly: true,
        // Nur für alle, die die Einzelnen nicht sehen dürfen
        condition: (data, _siblingData, { user }) =>
          isSelected(data) && Boolean(data?.audienceHasIndividuals) && !can(user as RoleUser, 'subscribers.manage', matrixOfUser(user)),
      },
    },
  ]
}
