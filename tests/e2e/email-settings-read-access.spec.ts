import { expect, type APIRequestContext } from '@playwright/test'
import { test } from '../utils/test'
import { withResetRetry } from '../utils/api-retry'
import { ADMIN_STORAGE_STATE } from '../utils/admin-auth'

/**
 * Lesezugriff auf die E-Mail-Einstellungen (Issue #424). Ohne Anmeldung ist nur `enabled` lesbar (der Anmeldedialog braucht es).
 * Alle SMTP-Felder, auch das Passwort, verlangen das Recht `settings.manage`. Das Passwort selbst verlässt den Server nie,
 * Konten mit dem Recht sehen die Maske. Die Tests laufen als Admin (storageState aus `global-setup.ts`).
 */
const ORIGIN = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000'
test.use({ storageState: ADMIN_STORAGE_STATE, extraHTTPHeaders: { Origin: ORIGIN } })
test.describe.configure({ mode: 'serial' })

const MASK = '••••••••'

test.describe('Lesezugriff auf die E-Mail-Einstellungen', { tag: ['@api', '@system'] }, () => {
  let admin: APIRequestContext
  let anonymous: APIRequestContext

  test.beforeAll(async ({ playwright }) => {
    admin = withResetRetry(await playwright.request.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { Origin: ORIGIN }, storageState: ADMIN_STORAGE_STATE }))
    anonymous = withResetRetry(await playwright.request.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { Origin: ORIGIN }, storageState: { cookies: [], origins: [] } }))
    const saved = await admin.post('/api/globals/email-settings', {
      data: { enabled: true, smtpHost: 'smtp.example.test', smtpUsername: 'e2e-benutzer', smtpPassword: 'e2e-geheimes-passwort', smtpFromAddress: 'status@example.test' },
    })
    expect(saved.status(), await saved.text()).toBe(200)
  })

  test.afterAll(async () => {
    await admin.post('/api/globals/email-settings', { data: { enabled: false } })
    await Promise.all([admin.dispose(), anonymous.dispose()])
  })

  test('ohne Anmeldung ist nur `enabled` lesbar, kein SMTP-Feld und nicht das Passwort', async () => {
    const response = await anonymous.get('/api/globals/email-settings')
    expect(response.status()).toBe(200)
    const body = await response.json()
    expect(body.enabled).toBe(true)
    for (const field of ['smtpHost', 'smtpPort', 'smtpSecure', 'smtpUsername', 'smtpPassword', 'smtpFromAddress', 'smtpFromName', 'smtpReplyTo', 'subscriberRequestTo', 'reportRecipients', 'reportMailLimitMb', 'unsubscribeLinks']) {
      expect(body, field).not.toHaveProperty(field)
    }
    expect(JSON.stringify(body)).not.toContain('e2e-geheimes-passwort')
  })

  test('mit dem Recht settings.manage sind die SMTP-Felder lesbar, das Passwort nur als Maske', async () => {
    const body = await (await admin.get('/api/globals/email-settings')).json()
    expect(body.smtpHost).toBe('smtp.example.test')
    expect(body.smtpUsername).toBe('e2e-benutzer')
    expect(body.smtpPassword).toBe(MASK)
    expect(JSON.stringify(body)).not.toContain('e2e-geheimes-passwort')
  })
})
