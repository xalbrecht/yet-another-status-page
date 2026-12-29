import { expect, type APIRequestContext, type Locator } from '@playwright/test'
import { test } from '../utils/test'
import { ADMIN_STORAGE_STATE } from '../utils/admin-auth'
import { createService, createServiceGroup } from '../utils/payload-helpers'

/**
 * Schritt „Benachrichtigen“ der geführten Seite (#443): Die Vorlage belegt vor, die Vorschau nennt die Wahl,
 * die Störung wird mit ihr angelegt.
 */
const ORIGIN = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000'
test.use({ storageState: ADMIN_STORAGE_STATE, extraHTTPHeaders: { Origin: ORIGIN } })

const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`

async function waitForHydration(element: Locator): Promise<void> {
  await expect
    .poll(() => element.evaluate((node) => Object.keys(node).some((key) => key.startsWith('__reactProps'))), { timeout: 30_000 })
    .toBe(true)
}

async function create(request: APIRequestContext, path: string, data: Record<string, unknown>) {
  const response = await request.post(path, { data })
  expect(response.status(), await response.text()).toBe(201)
  return (await response.json()).doc as { id: number }
}

test.describe('Admin: Empfänger im Assistenten', { tag: ['@admin', '@stoerungen', '@vorlagen', '@abonnenten'] }, () => {
  test('Vorlage belegt vor, leere Wahl sperrt die Vorschau, die Störung übernimmt die Wahl', async ({ page, request }) => {
    const id = unique()
    const serviceGroup = await createServiceGroup({ name: `Wahl Gruppe ${id}`, icon: 'Server' })
    await createService({ name: `Wahl Dienst ${id}`, group: serviceGroup.id })
    const group = await create(request, '/api/subscriber-groups', { name: `Wahl Empfänger ${id}` })
    const template = await create(request, '/api/message-templates', {
      name: `Wahl Vorlage ${id}`, kind: 'incident', status: 'investigating', impact: 'partial', title: `Titel ${id}`, body: 'Text', audience: 'selected', audienceGroups: [group.id],
    })

    await page.goto('/admin/incident-from-template', { timeout: 120_000 })
    const select = page.getByTestId('group')
    await waitForHydration(select)
    await select.selectOption(String(serviceGroup.id))
    await page.getByTestId('step-2').getByText(`Wahl Dienst ${id}`).click()
    await page.getByTestId('step-3').getByText(`Wahl Vorlage ${id}`).click()

    const step = page.getByTestId('step-5')
    await expect(page.getByTestId('audience-selected')).toBeChecked()
    const box = step.getByRole('checkbox', { name: new RegExp(`Wahl Empfänger ${id}`) })
    await expect(box).toBeChecked()

    await box.uncheck()
    await expect(page.getByTestId('audience-empty')).toBeVisible()
    await expect(page.getByTestId('preview-button')).toBeDisabled()
    await box.check()

    await page.getByTestId('preview-button').click()
    await expect(page.getByTestId('notified')).toContainText(`Wahl Empfänger ${id}`)
    const published = page.waitForResponse((response) => response.url().includes('/api/incidents/from-template'))
    await page.getByTestId('publish').click()
    const response = await published
    expect(response.status()).toBe(201)

    const incident = await (await request.get(`/api/incidents/${(await response.json()).id}?depth=0`)).json()
    expect(incident).toMatchObject({ audience: 'selected', audienceGroups: [group.id] })
    await request.delete(`/api/message-templates/${template.id}`)
  })

  test('Wartung: Die Vorlage belegt auch hier vor, die Wartung übernimmt die Wahl', async ({ page, request }) => {
    const id = unique()
    const serviceGroup = await createServiceGroup({ name: `Wahl W Gruppe ${id}`, icon: 'Server' })
    await createService({ name: `Wahl W Dienst ${id}`, group: serviceGroup.id })
    const group = await create(request, '/api/subscriber-groups', { name: `Wahl W Empfänger ${id}` })
    const template = await create(request, '/api/message-templates', {
      name: `Wahl W Vorlage ${id}`, kind: 'maintenance', status: 'upcoming', title: `Titel ${id}`, body: 'Text', audience: 'selected', audienceGroups: [group.id],
    })

    await page.goto('/admin/incident-from-template?kind=maintenance', { timeout: 120_000 })
    const select = page.getByTestId('group')
    await waitForHydration(select)
    await select.selectOption(String(serviceGroup.id))
    await page.getByTestId('step-2').getByText(`Wahl W Dienst ${id}`).click()
    await page.getByTestId('maintenance-kind').selectOption({ index: 1 })
    const start = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 16)
    await page.getByTestId('step-3').locator('input[type="datetime-local"]').first().fill(start)
    await page.getByTestId('step-4').getByText(`Wahl W Vorlage ${id}`).click()

    await expect(page.getByTestId('step-5').getByRole('checkbox', { name: new RegExp(`Wahl W Empfänger ${id}`) })).toBeChecked()
    await page.getByTestId('preview-button').click()
    await expect(page.getByTestId('notified')).toContainText(`Wahl W Empfänger ${id}`)
    const published = page.waitForResponse((response) => response.url().includes('/api/maintenances/from-template'))
    await page.getByTestId('publish').click()
    const response = await published
    expect(response.status()).toBe(201)

    const maintenance = await (await request.get(`/api/maintenances/${(await response.json()).id}?depth=0`)).json()
    expect(maintenance).toMatchObject({ audience: 'selected', audienceGroups: [group.id] })
    await request.delete(`/api/message-templates/${template.id}`)
  })
})
