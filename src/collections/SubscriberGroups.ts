import type { CollectionConfig } from 'payload'
import { anyRightAccess, rightAccess, rightFieldAccess } from '@/lib/access'
import { ta } from '@/lib/i18n/admin'
import { hiddenWithoutRight } from '@/lib/admin-menu'

// Menüpunkt und Seite nur für die Verwaltung. Die Schnittstelle bleibt lesbar, damit sich Gruppen an Meldungen wählen lassen.
const hiddenWithoutGroups = hiddenWithoutRight('subscriber-groups.manage')
const hiddenWithoutSubscribers = hiddenWithoutRight('subscribers.manage')

/**
 * Abonnentengruppen (#439): benannte Listen von Abonnenten, etwa „Leitung“. Die Mitgliedschaft steht am Abonnenten
 * (`subscribers.groups`). Nicht zu verwechseln mit den Dienstgruppen, die ein Abonnent selbst wählt.
 */
export const SubscriberGroups: CollectionConfig = {
  slug: 'subscriber-groups',
  labels: { singular: ta('Subscriber group'), plural: ta('Subscriber groups') },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'description', 'updatedAt'],
    group: ta('Notifications'),
    hidden: (args) => hiddenWithoutGroups(args) && hiddenWithoutSubscribers(args),
    description: ta('Named lists of subscribers, for example "Management". A subscriber is added to a group in the form of the subscriber.'),
  },
  access: {
    // Lesen darf, wer Gruppen oder Abonnenten verwaltet oder an einer Meldung eine Gruppe wählen kann
    read: anyRightAccess(['subscriber-groups.manage', 'subscribers.manage', 'notifications.manage', 'incidents.write', 'maintenances.write', 'templates.manage']),
    create: rightAccess('subscriber-groups.manage'),
    update: rightAccess('subscriber-groups.manage'),
    delete: rightAccess('subscriber-groups.manage'),
  },
  fields: [
    { name: 'name', type: 'text', required: true, unique: true, label: ta('Name') },
    { name: 'description', type: 'textarea', label: ta('Description') },
    {
      name: 'members',
      type: 'join',
      collection: 'subscribers',
      on: 'groups',
      label: ta('Members'),
      access: { read: rightFieldAccess('subscribers.manage') },
      admin: { defaultColumns: ['email', 'phone', 'type', 'active'], allowCreate: false },
    },
  ],
}
