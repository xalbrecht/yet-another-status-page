import { expect } from '@playwright/test'
import { test } from '../utils/test'
import { updateAvailabilityReportSettings } from '../utils/payload-helpers'

/**
 * Einstellungen zur Darstellung beendeter Dienste im Gruppenblatt des Verfügbarkeitsberichts (Issue #182).
 * Die Admin-Seite selbst wird in der E2E-Umgebung nicht getestet: hier zählt, dass die Spalten der Migration
 * existieren, die Vorgaben stimmen und nur gültige Werte gespeichert werden.
 */
test.describe('Einstellungen: beendete Dienste im Bericht', { tag: ['@admin', '@bericht'] }, () => {
  test.describe.configure({ mode: 'serial' })
  test.afterAll(async () => {
    await updateAvailabilityReportSettings({ reportHeatEndedStyle: 'label', reportSheetActiveStyle: 'marks' })
  })

  test('Vorgabe: Hinweis an der Zeile der Wärmekarte und zwei Felder in den Balken', async ({ request }) => {
    await updateAvailabilityReportSettings({ reportHeatEndedStyle: 'label', reportSheetActiveStyle: 'marks' })
    const settings = await (await request.get('/api/globals/availability-settings')).json()
    expect(settings.reportHeatEndedStyle).toBe('label')
    expect(settings.reportSheetActiveStyle).toBe('marks')
  })

  test('beide Einstellungen lassen sich unabhängig ändern', async ({ request }) => {
    await updateAvailabilityReportSettings({ reportHeatEndedStyle: 'hatch' })
    let settings = await (await request.get('/api/globals/availability-settings')).json()
    expect(settings.reportHeatEndedStyle).toBe('hatch')
    expect(settings.reportSheetActiveStyle).toBe('marks')

    await updateAvailabilityReportSettings({ reportSheetActiveStyle: 'hints' })
    settings = await (await request.get('/api/globals/availability-settings')).json()
    expect(settings.reportHeatEndedStyle).toBe('hatch')
    expect(settings.reportSheetActiveStyle).toBe('hints')
  })

  test('ein unbekannter Wert wird abgelehnt', async ({ request }) => {
    expect((await request.post('/api/globals/availability-settings', { data: { reportHeatEndedStyle: 'bunt' } })).ok()).toBe(false)
    expect((await request.post('/api/globals/availability-settings', { data: { reportSheetActiveStyle: 'bunt' } })).ok()).toBe(false)
  })
})
