import { postgresAdapter } from '@payloadcms/db-postgres'
import {
  BoldFeature,
  FixedToolbarFeature,
  ItalicFeature,
  lexicalEditor,
  LinkFeature,
  ParagraphFeature,
  StrikethroughFeature,
  UnderlineFeature,
} from '@payloadcms/richtext-lexical'
import { vercelBlobStorage } from '@payloadcms/storage-vercel-blob'
import path from 'path'
import { buildConfig, Plugin } from 'payload'
import { fileURLToPath } from 'url'
import { translations as payloadTranslations } from '@payloadcms/translations/all'

// Collections
import {
  Areas,
  Incidents,
  Maintenances,
  Media,
  MessageTemplates,
  Notifications,
  Roles,
  ServiceGroups,
  Services,
  ServiceStatusEvents,
  ShortCodeEntries,
  SubscriberGroups,
  Subscribers,
  Users,
} from '@/collections'

// Globals
import { AvailabilityReportSettings, EmailSettings, Settings, SmsSettings, StatusMessage, Ticker } from '@/globals'

// Tasks
import { sendNotificationFromCollectionHandler } from '@/tasks/sendNotificationFromCollection'

// Migrations
import { migrations } from '@/migrations'

// Optional OIDC/SSO
import { getOIDCPlugin, isOIDCPartiallyConfigured } from '@/lib/oidc'

// Optional Demo mode
import { isDemoMode } from '@/lib/demo'

// Utils
import { getServerUrl } from '@/lib/utils'
import { i18nState } from '@/lib/i18n/state'
import { withCancelButton, withCancelButtonGlobal } from '@/lib/admin-cancel'
import { getPayloadSecret } from '@/lib/secret'

const adminLanguage = (i18nState.language in payloadTranslations ? i18nState.language : 'en') as keyof typeof payloadTranslations

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

// Build plugins array (OIDC is optional)
const plugins: Plugin[] = []
const oidcPlugin = getOIDCPlugin()
if (oidcPlugin) {
  plugins.push(oidcPlugin)
  console.log('OIDC SSO enabled')
} else if (isOIDCPartiallyConfigured()) {
  console.warn('OIDC configuration incomplete - some OIDC_* env vars are set but not all required ones. SSO disabled.')
}

const isVercelBlobEnabled = !!process.env.BLOB_READ_WRITE_TOKEN

// Im Entwicklungsmodus schreibt Payload `src/payload-types.ts` und die Import-Map neu. Die Testumgebung schaltet das
// ab (PAYLOAD_AUTO_GENERATE=false), sonst ändert jeder Testlauf diese Dateien im Arbeitsverzeichnis.
const autoGenerate = process.env.PAYLOAD_AUTO_GENERATE !== 'false'
plugins.push(
  vercelBlobStorage({
    enabled: isVercelBlobEnabled,
    collections: {
      media: true,
    },
    token: process.env.BLOB_READ_WRITE_TOKEN || 'placeholder',
  })
)
if (isVercelBlobEnabled) {
  console.log('Vercel Blob storage enabled')
}

export default buildConfig({
  onInit: async (payload) => {
    // Grundrollen anlegen, falls sie fehlen (Entwicklungsmodus ohne Migrationen, leere Installation)
    const { ensureBuiltInRoles } = await import('@/lib/rights-store')
    await ensureBuiltInRoles(payload)
    const { ensureBuiltInAreas } = await import('@/lib/areas-store')
    await ensureBuiltInAreas(payload)
    if (isDemoMode()) {
      const { initDemoMode } = await import('@/lib/demo')
      await initDemoMode(payload)
    }
  },
  serverURL: getServerUrl(),
  csrf: [
    getServerUrl(),
  ],
  // Sprache der Admin-Oberfläche folgt DEFAULT_LANGUAGE (Standard: Englisch). Hat Payload für die
  // Sprache keine eigenen Texte, gilt Englisch.
  i18n: {
    supportedLanguages: { [adminLanguage]: payloadTranslations[adminLanguage]! },
    fallbackLanguage: adminLanguage,
  },
  admin: {
    user: Users.slug,
    // Datum und Uhrzeit in Listen: sprachabhängiges Muster von date-fns. Payloads Vorgabe
    // 'MMMM do yyyy, h:mm a' mischt englische Reihenfolge mit der Tageszeit der Sprache.
    dateFormat: 'PPP, p',
    meta: {
      titleSuffix: ' | Status',
    },
    components: {
      // Beide zeigen nichts, solange OIDC nicht eingerichtet ist
      beforeLogin: ['@/components/admin/SSOLoginButton#SSOLoginError'],
      afterLogin: ['@/components/admin/SSOLoginButton#SSOLoginButton'],
      beforeDashboard: ['@/components/admin/DashboardWidgets#DashboardWidgets', '@/components/admin/SystemInfo#SystemCard'],
      afterNavLinks: [
        '@/components/admin/nav/NavGroups#AvailabilityNavGroup',
        '@/components/admin/nav/NavGroups#HelpersNavGroup',
        '@/components/admin/nav/NavGroups#HelpNavGroup',
        '@/components/admin/SystemInfo#SystemNavLine',
      ],
      views: {
        availabilityReport: {
          Component: '@/components/admin/availability-report#AvailabilityReportView',
          path: '/verfuegbarkeitsbericht',
        },
        statusLog: {
          Component: '@/components/admin/status-log#StatusLogAdminView',
          path: '/protokoll-pflege',
        },
        help: {
          Component: '@/components/admin/help#HelpAdminView',
          // Die Seitenkennung steht als weiterer Pfadteil in der Adresse (`/admin/help/<id>`), Payload gleicht Ansichten ohne `exact` am Anfang ab
          path: '/help',
        },
        incidentFromTemplate: {
          Component: '@/components/admin/incident-wizard#IncidentFromTemplateView',
          path: '/incident-from-template',
        },
      },
    },
    importMap: { autoGenerate },
  },
  collections: [
    // Status collections
    ServiceGroups,
    Services,
    ServiceStatusEvents,
    ShortCodeEntries,
    Incidents,
    Maintenances,
    MessageTemplates,
    // Notification collections
    Notifications,
    SubscriberGroups,
    Subscribers,
    // Admin collections
    Users,
    Roles,
    Areas,
    Media,
  ].map(withCancelButton),
  globals: [Settings, StatusMessage, AvailabilityReportSettings, EmailSettings, SmsSettings, Ticker].map(withCancelButtonGlobal),
  plugins,
  editor: lexicalEditor({
    features: () => [
      ParagraphFeature(),
      BoldFeature(),
      ItalicFeature(),
      UnderlineFeature(),
      StrikethroughFeature(),
      LinkFeature(),
      FixedToolbarFeature(),
    ],
  }),
  secret: getPayloadSecret(),
  typescript: {
    outputFile: path.resolve(dirname, 'src/payload-types.ts'),
    autoGenerate,
  },
  db: postgresAdapter({
    pool: {
      connectionString: process.env.DATABASE_URI || process.env.POSTGRES_URL || '',
    },
    prodMigrations: migrations,
  }),
  // Jobs Queue configuration
  jobs: {
    tasks: [
      {
        slug: 'sendNotificationFromCollection',
        handler: sendNotificationFromCollectionHandler as any,
        inputSchema: [
          { name: 'notificationId', type: 'text', required: true },
          { name: 'channel', type: 'text', required: true },
          { name: 'subject', type: 'text' },
          { name: 'emailBody', type: 'text' },
          { name: 'smsBody', type: 'text' },
          { name: 'itemTitle', type: 'text', required: true },
          { name: 'itemUrl', type: 'text', required: true },
        ],
        retries: 3,
      },
    ],
  },
})
