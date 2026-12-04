import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adminMenuVisibility } from '@/lib/admin-menu'

/** Sichtbarkeit der Menüpunkte außerhalb der Sammlungen je Rolle (Issue #309). */
const user = (...roles: Array<'admin' | 'servicedesk' | 'produktmanager'>) => ({ roles })

test('Administrator sieht Verfügbarkeit und alle Hilfsfunktionen', () => {
  assert.deepEqual(adminMenuVisibility(user('admin')), { availability: true, reportSettings: true, statusLog: true, recompute: true, helpers: true })
})

test('Produktmanager sieht Verfügbarkeit und das Statusprotokoll, nicht die Nachrechnung', () => {
  assert.deepEqual(adminMenuVisibility(user('produktmanager')), { availability: true, reportSettings: false, statusLog: true, recompute: false, helpers: true })
})

test('ServiceDesk sieht keine der drei Punkte, die Gruppen entfallen', () => {
  assert.deepEqual(adminMenuVisibility(user('servicedesk')), { availability: false, reportSettings: false, statusLog: false, recompute: false, helpers: false })
})

test('ohne Rolle und ohne Benutzer ist nichts sichtbar', () => {
  assert.deepEqual(adminMenuVisibility(user()), { availability: false, reportSettings: false, statusLog: false, recompute: false, helpers: false })
  assert.deepEqual(adminMenuVisibility(null), { availability: false, reportSettings: false, statusLog: false, recompute: false, helpers: false })
})

test('mehrere Rollen addieren sich', () => {
  assert.equal(adminMenuVisibility(user('servicedesk', 'produktmanager')).availability, true)
})

test('gesperrte Nachrechnung: Administrator behält das Statusprotokoll, die Nachrechnung fehlt', () => {
  assert.deepEqual(adminMenuVisibility(user('admin'), { statusLogMaintenanceDisabled: true }), {
    availability: true, reportSettings: true, statusLog: true, recompute: false, helpers: true,
  })
})

test('eine übergebene Matrix ersetzt die Vorgabe: ServiceDesk mit Berichtsrecht sieht Verfügbarkeit und Statusprotokoll', () => {
  const matrix = { servicedesk: ['report.view', 'statuslog.read'] }
  assert.deepEqual(adminMenuVisibility(user('servicedesk'), { matrix }), {
    availability: true, reportSettings: false, statusLog: true, recompute: false, helpers: true,
  })
  assert.deepEqual(adminMenuVisibility(user('produktmanager'), { matrix }), {
    availability: false, reportSettings: false, statusLog: false, recompute: false, helpers: false,
  })
})
