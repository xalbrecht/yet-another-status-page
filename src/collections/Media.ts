import type { CollectionConfig } from 'payload'
import { ta } from '@/lib/i18n/admin'
import { rightAccess } from '@/lib/access'
import { hiddenWithoutRight } from '@/lib/admin-menu'

export const Media: CollectionConfig = {
  slug: 'media',
  labels: { singular: ta('Media', 'single'), plural: ta('Media') },
  admin: {
    group: ta('Admin'),
    // Ohne `media.manage` hat die Seite keinen Nutzen (Issue #405): Menüpunkt und Seite entfallen, die Schnittstelle bleibt öffentlich lesbar
    hidden: hiddenWithoutRight('media.manage'),
  },
  access: {
    read: () => true,
    create: rightAccess('media.manage'),
    update: rightAccess('media.manage'),
    delete: rightAccess('media.manage'),
  },
  upload: {
    staticDir: 'public/media',
    mimeTypes: ['image/*', 'application/pdf'],
  },
  fields: [
    {
      name: 'alt',
      type: 'text',
      required: true,
      label: ta('Alt Text'),
      admin: {
        description: ta('Alternative text for accessibility'),
      },
    },
  ],
}
