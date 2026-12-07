import { expect, type APIRequestContext, type Page } from '@playwright/test'
import { test } from '../utils/test'
import { createService, createServiceGroup } from '../utils/payload-helpers'
import { ADMIN_STORAGE_STATE, warmUpAdmin } from '../utils/admin-auth'

/**
 * Hinweis auf offene Entwürfe im Formular einer Störung oder Wartung (Issue #330).
 * Mit Haken „Benachrichtigungsentwurf erstellen“ legt das Speichern einen Entwurf an, das Formular nennt ihn und verlinkt ihn.
 * Ohne Haken bleibt das Formular ohne Hinweis. Die Entwürfe entstehen nach dem Ende der Transaktion: Jeder Test wartet zuerst auf
 * den Entwurf in der Schnittstelle, bevor er die Anzeige prüft, und prüft das Fehlen erst über einen Vergleichsfall.
 */
test.use({ storageState: ADMIN_STORAGE_STATE })

const DAY = 24 * 3600 * 1000

async function newService(label: string) {
  const id = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`
  const group = await createServiceGroup({ name: `Entwurf ${label} Gruppe ${id}`, icon: 'Server' })
  return createService({ name: `Entwurf ${label} Dienst ${id}`, group: group.id })
}

async function draftIds(request: APIRequestContext, relation: 'relatedIncident' | 'relatedMaintenance', id: number): Promise<number[]> {
  const response = await request.get(`/api/notifications?where[${relation}][equals]=${id}&where[status][equals]=draft&limit=50&depth=0`)
  return ((await response.json()).docs as Array<{ id: number }>).map((doc) => doc.id)
}

async function createIncident(request: APIRequestContext, serviceId: number, createNotificationDraft: boolean) {
  const response = await request.post('/api/incidents', {
    data: {
      title: `Entwurf Störung ${Date.now()}`,
      impact: 'partial',
      affectedServices: [serviceId],
      updates: [{ status: 'investigating', message: 'Text', createNotificationDraft }],
    },
  })
  expect(response.status()).toBe(201)
  return (await response.json()).doc.id as number
}

async function createMaintenance(request: APIRequestContext, serviceId: number, createNotificationDraft: boolean) {
  const response = await request.post('/api/maintenances', {
    data: {
      title: `Entwurf Wartung ${Date.now()}`,
      maintenanceKind: 'sla',
      status: 'upcoming',
      scheduledStartAt: new Date(Date.now() + 2 * DAY).toISOString(),
      affectedServices: [serviceId],
      createNotificationDraft,
    },
  })
  expect(response.status()).toBe(201)
  return (await response.json()).doc.id as number
}

/** Öffnet das Formular und wartet, bis die Abfrage der Entwürfe beantwortet ist. */
async function openForm(page: Page, collection: 'incidents' | 'maintenances', id: number) {
  const answered = page.waitForResponse((res) => res.url().includes('/api/notifications?') && res.url().includes('draft'), { timeout: 60_000 })
  await page.goto(`/admin/collections/${collection}/${id}`)
  await answered
}

test.describe('Admin: Hinweis auf Entwürfe im Formular', { tag: ['@admin', '@stoerungen', '@wartungen', '@abonnenten'] }, () => {
  test.describe.configure({ mode: 'serial', timeout: 120_000 })

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240000)
    const page = await browser.newPage({ storageState: ADMIN_STORAGE_STATE })
    await warmUpAdmin(page)
    await page.close()
  })

  test('Störung mit Entwurf: Hinweis mit Link auf den Entwurf', async ({ page, request }) => {
    const service = await newService('Störung')
    const id = await createIncident(request, service.id, true)
    await expect.poll(() => draftIds(request, 'relatedIncident', id), { timeout: 20_000 }).toHaveLength(1)
    const [draft] = await draftIds(request, 'relatedIncident', id)

    await openForm(page, 'incidents', id)
    const notice = page.getByTestId('draft-notice')
    await expect(notice).toBeVisible()
    await expect(notice.getByRole('link')).toHaveAttribute('href', `/admin/collections/notifications/${draft}`)
    await notice.getByRole('link').click()
    await expect(page).toHaveURL(new RegExp(`/admin/collections/notifications/${draft}$`))
  })

  test('Störung ohne Entwurf: kein Hinweis', async ({ page, request }) => {
    const service = await newService('Störung ohne')
    const withDraft = await createIncident(request, service.id, true)
    const id = await createIncident(request, service.id, false)
    await expect.poll(() => draftIds(request, 'relatedIncident', withDraft), { timeout: 20_000 }).toHaveLength(1)
    expect(await draftIds(request, 'relatedIncident', id)).toHaveLength(0)

    await openForm(page, 'incidents', id)
    await expect(page.getByTestId('draft-notice')).toHaveCount(0)
  })

  test('Störung: Hinweis erscheint nach dem Speichern einer Aktualisierung, ohne neu zu laden', async ({ page, request }) => {
    const service = await newService('Speichern')
    const id = await createIncident(request, service.id, false)
    await openForm(page, 'incidents', id)
    await expect(page.getByTestId('draft-notice')).toHaveCount(0)

    await page.getByRole('button', { name: 'Add Update' }).click()
    await page.locator('#field-updates__1__status').click()
    await page.keyboard.type('Identified')
    await page.keyboard.press('Enter')
    await page.locator('#field-updates__1__message').fill('Ursache gefunden')
    await page.locator('#action-save').click()

    await expect(page.getByTestId('draft-notice')).toBeVisible({ timeout: 30_000 })
    const [draft] = await draftIds(request, 'relatedIncident', id)
    await expect(page.getByTestId('draft-notice').getByRole('link')).toHaveAttribute('href', `/admin/collections/notifications/${draft}`)
  })

  test('Wartung mit Entwurf: Hinweis mit Link auf den Entwurf', async ({ page, request }) => {
    const service = await newService('Wartung')
    const id = await createMaintenance(request, service.id, true)
    await expect.poll(() => draftIds(request, 'relatedMaintenance', id), { timeout: 20_000 }).toHaveLength(1)
    const [draft] = await draftIds(request, 'relatedMaintenance', id)

    await openForm(page, 'maintenances', id)
    await expect(page.getByTestId('draft-notice').getByRole('link')).toHaveAttribute('href', `/admin/collections/notifications/${draft}`)
  })

  test('Wartung ohne Entwurf: kein Hinweis', async ({ page, request }) => {
    const service = await newService('Wartung ohne')
    const withDraft = await createMaintenance(request, service.id, true)
    const id = await createMaintenance(request, service.id, false)
    await expect.poll(() => draftIds(request, 'relatedMaintenance', withDraft), { timeout: 20_000 }).toHaveLength(1)
    expect(await draftIds(request, 'relatedMaintenance', id)).toHaveLength(0)

    await openForm(page, 'maintenances', id)
    await expect(page.getByTestId('draft-notice')).toHaveCount(0)
  })
})
