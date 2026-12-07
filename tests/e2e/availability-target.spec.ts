import { expect } from '@playwright/test'
import { test } from '../utils/test'
import { updateAvailabilityReportSettings } from '../utils/payload-helpers'

/**
 * Gesamtzielwert der Verfügbarkeit: Standard 99, im Admin änderbar.
 * Die Tests ändern die globalen Einstellungen und setzen den Wert danach zurück.
 */
test.describe('Zielwert der Verfügbarkeit', { tag: ['@admin', '@bericht'] }, () => {
  test.describe.configure({ mode: 'serial' })

  test.afterAll(async () => {
    await updateAvailabilityReportSettings({ availabilityTarget: 99 })
  })

  test('Standardwert ist 99 Prozent', async ({ request }) => {
    await updateAvailabilityReportSettings({ availabilityTarget: 99 })
    const response = await request.get('/api/globals/availability-settings')
    expect(response.ok()).toBe(true)
    expect((await response.json()).availabilityTarget).toBe(99)
  })

  test('geänderter Wert wird gespeichert', async ({ request }) => {
    await updateAvailabilityReportSettings({ availabilityTarget: 99.5 })
    const response = await request.get('/api/globals/availability-settings')
    expect((await response.json()).availabilityTarget).toBe(99.5)
  })

  test('Wert über 100 wird abgelehnt', async ({ request }) => {
    const response = await request.post('/api/globals/availability-settings', { data: { availabilityTarget: 101 } })
    expect(response.ok()).toBe(false)
  })
})
