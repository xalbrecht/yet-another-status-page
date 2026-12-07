import { expect, request as pwRequest, type APIRequestContext } from '@playwright/test'
import { test } from '../utils/test'
import { ADMIN_STORAGE_STATE } from '../utils/admin-auth'

/**
 * Seite „Statusmeldung“ (Issue #311): Wartungsmodus und eigene Statusmeldung stehen im Global `status-message`, nicht mehr
 * in den Website-Einstellungen. Die Tests laufen als Admin und legen Benutzer für ServiceDesk und Produktmanager an.
 */
const ORIGIN = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000'
test.use({ storageState: ADMIN_STORAGE_STATE, extraHTTPHeaders: { Origin: ORIGIN } })

const PASSWORD = 'e2e-meldung-Passwort-1'
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`

const setMessage = (request: APIRequestContext, data: Record<string, unknown>) => request.post('/api/globals/status-message', { data })
const publicStatus = async (request: APIRequestContext) =>
  (await (await request.get('/api/v1/status')).json()) as { data: { status: string; message: string | null } }

test.describe('Statusmeldung', { tag: ['@admin', '@statusseite'] }, () => {
  test.describe.configure({ mode: 'serial' })
  test.afterEach(async ({ request }) => {
    await setMessage(request, { maintenanceModeEnabled: false, customStatusMessage: '' })
  })

  test('Wartungsmodus und eigene Meldung erscheinen in der öffentlichen Schnittstelle', async ({ request }) => {
    const before = await publicStatus(request)
    expect(before.data.status).not.toBe('maintenance')

    expect((await setMessage(request, { maintenanceModeEnabled: true })).status()).toBe(200)
    expect((await publicStatus(request)).data.status).toBe('maintenance')

    expect((await setMessage(request, { customStatusMessage: 'Planmäßige Wartung bis 18:00 Uhr' })).status()).toBe(200)
    expect((await publicStatus(request)).data.message).toBe('Planmäßige Wartung bis 18:00 Uhr')

    // Leer lassen stellt die automatische Meldung wieder her, ausgeschaltet gilt wieder der Zustand der Dienste
    await setMessage(request, { maintenanceModeEnabled: false, customStatusMessage: '' })
    const after = await publicStatus(request)
    expect(after.data.message).toBeNull()
    expect(after.data.status).toBe(before.data.status)
  })

  test('die eigene Meldung steht auf der Statusseite', async ({ page, request }) => {
    const text = `Meldung ${unique()}`
    await setMessage(request, { customStatusMessage: text })
    await page.goto('/', { waitUntil: 'load' })
    await expect(page.getByText(text)).toBeVisible()
  })

  test('die Website-Einstellungen enthalten die zwei Felder nicht mehr', async ({ request }) => {
    const settings = (await (await request.get('/api/globals/settings?depth=0')).json()) as Record<string, unknown>
    expect(settings).not.toHaveProperty('maintenanceModeEnabled')
    expect(settings).not.toHaveProperty('customStatusMessage')
  })

  for (const role of ['servicedesk', 'produktmanager'] as const) {
    test(`${role}: kein Lesen und kein Ändern, auch nicht über die Schnittstelle`, async ({ request }) => {
      const email = `meldung-${role}-${unique()}@example.com`
      const created = await request.post('/api/users', { data: { email, password: PASSWORD, roles: [role], assignments: [{ role, areas: ['all'] }] } })
      expect(created.status()).toBe(201)
      const id = (await created.json()).doc.id as number
      const client = await pwRequest.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { Origin: ORIGIN } })
      try {
        expect((await client.post('/api/users/login', { data: { email, password: PASSWORD } })).status()).toBe(200)
        expect((await client.get('/api/globals/status-message')).status()).toBe(403)
        expect((await setMessage(client, { maintenanceModeEnabled: true })).status()).toBe(403)
        expect((await publicStatus(request)).data.status).not.toBe('maintenance')
      } finally {
        await client.dispose()
        await request.delete(`/api/users/${id}`)
      }
    })
  }
})
