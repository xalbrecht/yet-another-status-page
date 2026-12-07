import { expect } from '@playwright/test'
import { test } from '../utils/test'
import { ADMIN_STORAGE_STATE } from '../utils/admin-auth'
import { createService, createServiceGroup } from '../utils/payload-helpers'

/**
 * Abgelehntes Löschen im Admin-Bereich (Issue #302). Ein aktiver Dienst und eine Gruppe mit Diensten lassen sich nicht
 * löschen. Die Schnittstelle nennt den Grund (HTTP 409), der Admin-Bereich zeigt ihn an. Die Tests laufen als Admin.
 */
const ORIGIN = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000'
test.use({ storageState: ADMIN_STORAGE_STATE, extraHTTPHeaders: { Origin: ORIGIN } })

const DAY = 24 * 60 * 60 * 1000
const daysFromNow = (days: number) => new Date(Date.now() + days * DAY).toISOString()
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`

const ACTIVE_SERVICE_REASON = /service is active|Dienst ist aktiv/i
const GROUP_REASON = /group still contains services|Gruppe enthält noch Dienste/i

test('eine Gruppe mit Diensten lässt sich nicht löschen, die Schnittstelle nennt den Grund', { tag: ['@admin', '@system'] }, async ({ request }) => {
  const suffix = unique()
  const group = await createServiceGroup({ name: `Löschen ${suffix}`, slug: `loeschen-${suffix}` })
  const service = await createService({ name: `Dienst ${suffix}`, slug: `dienst-${suffix}`, group: group.id, startsAt: daysFromNow(-5) })

  const single = await request.delete(`/api/service-groups/${group.id}`)
  expect(single.status()).toBe(409)
  expect((await single.json()).errors[0].message).toMatch(GROUP_REASON)

  const bulk = await request.delete(`/api/service-groups?where[id][in]=${group.id}`)
  expect(bulk.status()).toBe(400)
  expect((await bulk.json()).errors[0].message).toMatch(GROUP_REASON)

  // Der Eintrag bleibt bestehen, nach dem Entfernen des Dienstes lässt sich die Gruppe löschen.
  expect((await request.get(`/api/service-groups/${group.id}`)).status()).toBe(200)
  await request.patch(`/api/services/${service.id}`, { data: { endsAt: daysFromNow(-1) } })
  expect((await request.delete(`/api/services/${service.id}`)).status()).toBe(200)
  expect((await request.delete(`/api/service-groups/${group.id}`)).status()).toBe(200)
})

test('ein aktiver Dienst lässt sich nicht löschen, die Schnittstelle nennt den Grund', { tag: ['@admin', '@system'] }, async ({ request }) => {
  const suffix = unique()
  const group = await createServiceGroup({ name: `Aktiv ${suffix}`, slug: `aktiv-${suffix}` })
  const service = await createService({ name: `Aktiv ${suffix}`, slug: `aktiv-dienst-${suffix}`, group: group.id, startsAt: daysFromNow(-5) })
  try {
    const single = await request.delete(`/api/services/${service.id}`)
    expect(single.status()).toBe(409)
    expect((await single.json()).errors[0].message).toMatch(ACTIVE_SERVICE_REASON)
  } finally {
    await request.patch(`/api/services/${service.id}`, { data: { endsAt: daysFromNow(-1) } })
    await request.delete(`/api/services/${service.id}`)
    await request.delete(`/api/service-groups/${group.id}`)
  }
})

test('die Liste der Gruppen zeigt den Grund des abgelehnten Löschens', { tag: ['@admin', '@system'] }, async ({ page, request }) => {
  const suffix = unique()
  const name = `Liste ${suffix}`
  const group = await createServiceGroup({ name, slug: `liste-${suffix}` })
  const service = await createService({ name: `Liste ${suffix}`, slug: `liste-dienst-${suffix}`, group: group.id, startsAt: daysFromNow(-5) })
  try {
    await page.goto(`/admin/collections/service-groups/${group.id}`, { timeout: 120_000 })
    await page.locator('.doc-controls__popup .popup-button, .doc-controls__popup button').first().click()
    await page.getByRole('button', { name: /^(Delete|Löschen)/ }).first().click()
    await page.locator('dialog, [role=dialog], .confirmation-modal').getByRole('button', { name: /^(Confirm|Bestätigen)/ }).click()
    const toast = page.locator('[data-sonner-toast]').first()
    await expect(toast).toContainText(GROUP_REASON)
    await expect(toast).not.toContainText(/unknown error|Something went wrong/i)
  } finally {
    await request.patch(`/api/services/${service.id}`, { data: { endsAt: daysFromNow(-1) } })
    await request.delete(`/api/services/${service.id}`)
    await request.delete(`/api/service-groups/${group.id}`)
  }
})
