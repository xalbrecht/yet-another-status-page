import type { CollectionConfig } from 'payload'
import { rightAccess, rightFieldAccess, servicesRead } from '@/lib/access'
import { refusal } from '@/lib/api-refusal'
import { ta } from '@/lib/i18n/admin'
import { invalidateLagebild } from '@/lib/lagebild-invalidate'
import { localizedDateAdmin } from '@/lib/localizedDateAdmin'
import { resolveDateTimeConfig } from '@/lib/datetime'
import { lockServiceWrites } from '@/lib/short-code-lock'
import { writeShortCodeEntry } from '@/lib/short-code-store'
import { canDeleteService, dayBoundary, endsAtBeforeStart } from '@/lib/service-lifecycle'

export const serviceStatusOptions = [
  { label: ta('Operational'), value: 'operational' },
  { label: ta('Impairment'), value: 'degraded' },
  { label: ta('Partial Outage'), value: 'partial' },
  { label: ta('Severe Outage'), value: 'major' },
  { label: ta('Under Maintenance'), value: 'maintenance' },
] as const

export type ServiceStatus = (typeof serviceStatusOptions)[number]['value']

/** Rundet die Eingabe auf Tagesanfang (Beginn) bzw. Tagesende (Ende) in der Zeitzone der Installation. */
const toDayBoundary =
  (edge: 'start' | 'end') =>
  async ({ value, req }: { value?: unknown; req: { payload: { findGlobal: (args: { slug: 'settings' }) => Promise<unknown> } } }) => {
    if (typeof value !== 'string' && !(value instanceof Date)) return value
    const settings = (await req.payload.findGlobal({ slug: 'settings' })) as Parameters<typeof resolveDateTimeConfig>[0]
    return dayBoundary(new Date(value), edge, resolveDateTimeConfig(settings).timezone).toISOString()
  }

export const Services: CollectionConfig = {
  slug: 'services',
  labels: { singular: ta('Service'), plural: ta('Services') },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'shortCode', 'group', 'status', 'startsAt', 'endsAt', 'updatedAt'],
    group: ta('Status'),
    components: {
      beforeListTable: ['@/components/admin/ServiceStateFilter#ServiceStateFilter'],
    },
  },
  orderable: true,
  access: {
    read: servicesRead,
    create: rightAccess('services.write'),
    update: rightAccess('services.write'),
    delete: rightAccess('services.write'),
  },
  hooks: {
    beforeOperation: [
      // Vor dem Lesen des Dienstes, sonst schreibt das Speichern ein veraltetes Kürzel zurück (Issue #421)
      async ({ args, operation, req }) => {
        if (operation === 'update') await lockServiceWrites(req, 'shared')
        return args
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, operation, req }) => {
        // Zustandsänderung ins Statusprotokoll schreiben (Grundlage des Lagebilds)
        if (operation === 'create' || previousDoc?.status !== doc.status) {
          await req.payload.create({
            collection: 'service-status-events',
            data: { service: doc.id, status: doc.status, changedAt: new Date().toISOString(), source: 'operation' },
            req,
          })
        }
        invalidateLagebild()
        return doc
      },
    ],
    // Die Einträge müssen vor dem Dienst entfallen: Der Fremdschlüssel steht auf
    // „ON DELETE SET NULL“, die Spalte ist aber NOT NULL. Ein Löschen danach scheitert mit HTTP 500.
    beforeDelete: [
      async ({ id, req }) => {
        // Löschen nur nach dem Ende (HTTP 409). Die Prüfung gilt für Admin, Sammellöschen und Schnittstelle.
        const service = await req.payload.findByID({ collection: 'services', id, depth: 0, req })
        const verdict = canDeleteService(service, Date.now())
        if (!verdict.ok) {
          throw refusal(
            verdict.reason === 'active'
              ? ta('The service is active. Set an end date first, then delete it after the end')
              : ta('The end date of the service has not passed yet. Delete it after the end'),
          )
        }
        // Das Kürzel bleibt gesperrt, das Protokoll nennt den Zeitpunkt (Issue #421)
        if (service.shortCode) {
          await writeShortCodeEntry(req, { code: service.shortCode, service: service.id, serviceName: service.name, action: 'removed' })
        }
        await req.payload.delete({
          collection: 'service-status-events',
          where: { service: { equals: id } },
          req,
        })
      },
    ],
    afterDelete: [
      () => {
        invalidateLagebild()
      },
    ],
  },
  fields: [
    {
      // Hinweis zum Löschen, nur bei bestehenden Diensten
      name: 'deleteNotice',
      type: 'ui',
      admin: {
        components: {
          Field: '@/components/admin/ServiceDeleteNotice#ServiceDeleteNotice',
        },
      },
    },
    {
      name: 'name',
      type: 'text',
      required: true,
      label: ta('Service Name'),
    },
    {
      name: 'slug',
      type: 'text',
      label: ta('Slug'),
      required: true,
      unique: true,
      admin: {
        description: ta('URL-friendly identifier (e.g., "api-gateway")'),
      },
      hooks: {
        beforeValidate: [
          ({ value, data }) => {
            if (!value && data?.name) {
              return data.name
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/(^-|-$)/g, '')
            }
            return value
          },
        ],
      },
    },
    {
      // Stabile Kennung für externe Systeme (Issue #421). Geschrieben wird nur über `short-code-store.ts`: Das Feldrecht
      // sperrt Admin-Formular, REST und GraphQL.
      name: 'shortCode',
      type: 'text',
      unique: true,
      label: ta('Short code'),
      access: { create: () => false, update: () => false },
      hooks: { beforeDuplicate: [() => null] },
      admin: {
        disableBulkEdit: true,
        components: { Field: '@/components/admin/short-code/ShortCodeField#ShortCodeField' },
      },
    },
    {
      name: 'description',
      type: 'textarea',
      label: ta('Description'),
      admin: {
        description: ta('Optional description for this service'),
      },
    },
    {
      name: 'group',
      type: 'relationship',
      relationTo: 'service-groups',
      required: true,
      label: ta('Service Group'),
      admin: {
        description: ta('Which group this service belongs to'),
      },
    },
    {
      name: 'status',
      label: ta('Status'),
      type: 'select',
      required: true,
      defaultValue: 'operational',
      options: [...serviceStatusOptions],
      admin: {
        description: ta('Current status of the service'),
      },
    },
    {
      // Zustand, den der Dienst hatte, als ihn der erste offene Vorfall erfasste (nie „Wartung“). Die Behebung des letzten
      // Vorfalls kann dorthin zurückkehren (Issue #210). Nur die Berechnung der Dienstzustände schreibt das Feld.
      name: 'statusBeforeIncident',
      label: ta('Status before the incident'),
      type: 'select',
      options: serviceStatusOptions.filter((option) => option.value !== 'maintenance'),
      access: { read: rightFieldAccess('services.write'), create: rightFieldAccess('services.write'), update: rightFieldAccess('services.write') },
      admin: {
        readOnly: true,
        description: ta('Remembered when an incident first covers the service. The service can return to it when the last open incident ends'),
      },
    },
    {
      name: 'startsAt',
      type: 'date',
      required: true,
      label: ta('Start'),
      defaultValue: () => new Date().toISOString(),
      hooks: { beforeValidate: [toDayBoundary('start')] },
      admin: localizedDateAdmin({
        position: 'sidebar',
        pickerAppearance: 'dayOnly',
        description: ta('First day the service is operated. Before this day it does not appear on the status page'),
      }),
    },
    {
      name: 'endsAt',
      type: 'date',
      label: ta('End'),
      hooks: { beforeValidate: [toDayBoundary('end')] },
      validate: (value: unknown, { data }: { data?: Record<string, unknown> }) => {
        const startsAt = data?.startsAt as string | undefined
        if (value && startsAt && endsAtBeforeStart(startsAt, value as string)) return ta('The end must not be before the start')
        return true
      },
      admin: localizedDateAdmin({
        position: 'sidebar',
        pickerAppearance: 'dayOnly',
        startField: 'startsAt',
        description: ta('Last day the service is operated. The end day still counts. Leave empty while the service is operated'),
      }),
    },
    {
      // Zielwert des Dienstes. Noch ohne Eingabe im Admin, leer = erbt von Gruppe oder Gesamt.
      name: 'availabilityTarget',
      type: 'number',
      label: ta('Availability target (%)'),
      min: 0,
      max: 100,
      admin: { hidden: true },
    },
  ],
}
