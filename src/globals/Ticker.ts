import type { GlobalConfig } from 'payload'
import { ta } from '@/lib/i18n/admin'
import { rightAccess } from '@/lib/access'
import { hiddenWithoutRight } from '@/lib/admin-menu'
import { localizedDateAdmin } from '@/lib/localizedDateAdmin'
import { safeTickerLink, TICKER_MAX_LENGTH } from '@/lib/ticker'

/**
 * Laufband mit Tagesmeldung und Kennzeichnung der Umgebung (Issue #398). Eigenes Global mit eigenem Recht
 * `ticker.manage`, damit der Administrator es einer Rolle (etwa dem ServiceDesk) geben kann, ohne die Website-Einstellungen
 * freizugeben. Die Statusseite und der Admin-Bereich lesen das Global über die lokale Schnittstelle, die Zugriffsregel
 * gilt nur für die REST-Schnittstelle und die Oberfläche.
 */
export const Ticker: GlobalConfig = {
  slug: 'ticker',
  label: ta('Ticker'),
  admin: {
    group: ta('Configuration'),
    // Ohne das Recht gibt es hier nur gesperrte Felder: Menüpunkt und Seite entfallen (wie bei den Einstellungen)
    hidden: hiddenWithoutRight('ticker.manage'),
  },
  access: {
    read: rightAccess('ticker.manage'),
    update: rightAccess('ticker.manage'),
  },
  fields: [
    {
      name: 'enabled',
      type: 'checkbox',
      defaultValue: false,
      label: ta('Show ticker'),
      admin: {
        description: ta('Shows the text as a moving line at the top of the page. Turn it off to hide it without losing the text.'),
      },
    },
    {
      name: 'text',
      type: 'text',
      label: ta('Text'),
      maxLength: TICKER_MAX_LENGTH,
      admin: {
        description: ta('One sentence in one line, up to 280 characters. Texts up to 70 characters stay still in the middle, longer texts move.'),
      },
    },
    {
      name: 'style',
      type: 'select',
      label: ta('Style'),
      defaultValue: 'info',
      options: [
        { label: ta('Information'), value: 'info' },
        { label: ta('Note'), value: 'hint' },
        { label: ta('Warning'), value: 'warn' },
        { label: ta('Success'), value: 'ok' },
        { label: ta('Neutral'), value: 'neutral' },
      ],
      admin: {
        description: ta('The colours are fixed and readable in the light and the dark design.'),
      },
    },
    {
      name: 'speed',
      type: 'select',
      label: ta('Speed'),
      defaultValue: 'normal',
      options: [
        { label: ta('Slow'), value: 'slow' },
        { label: ta('Normal'), value: 'normal' },
        { label: ta('Fast'), value: 'fast' },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'showOnHome', type: 'checkbox', defaultValue: true, label: ta('Show on the start page'), admin: { description: ta('Also applies to the help and to the pages to confirm, change and cancel notifications.') } },
        { name: 'showOnIncident', type: 'checkbox', defaultValue: true, label: ta('Show on pages of incidents and maintenances') },
        { name: 'showOnHistory', type: 'checkbox', defaultValue: true, label: ta('Show on the history') },
        { name: 'showOnAdmin', type: 'checkbox', defaultValue: true, label: ta('Show in the admin area') },
      ],
    },
    {
      name: 'dismissible',
      type: 'checkbox',
      defaultValue: true,
      label: ta('Dismissible'),
      admin: {
        description: ta('Visitors can hide the ticker until the end of the session. A new text appears again.'),
      },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'showFrom',
          type: 'date',
          label: ta('Show from'),
          admin: localizedDateAdmin({ description: ta('Leave empty to show the ticker right away.') }),
        },
        {
          name: 'showUntil',
          type: 'date',
          label: ta('Show until'),
          admin: localizedDateAdmin({
            startField: 'showFrom',
            description: ta('Leave empty to show the ticker without an end. Outside the period nothing appears, the ticker stays saved.'),
          }),
        },
      ],
    },
    {
      name: 'link',
      type: 'text',
      label: ta('Link (optional)'),
      validate: (value: string | null | undefined) =>
        !value || safeTickerLink(value) ? true : ta('Enter an address starting with https:// or http://, or a path of this site starting with /.'),
      admin: {
        description: ta('If set, the whole text is a link.'),
      },
    },
    {
      name: 'environment',
      type: 'select',
      label: ta('Environment label'),
      defaultValue: 'none',
      options: [
        { label: ta('None'), value: 'none' },
        { label: ta('Test system'), value: 'test' },
        { label: ta('Development system'), value: 'dev' },
      ],
      admin: {
        description: ta(
          'A violet line above the ticker on every page of the status page and the admin area. It cannot be dismissed and does not depend on the ticker or its period. The setting is stored in the database: after copying the database to another environment set it again.',
        ),
      },
    },
  ],
}
