import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adminMenuVisibility, hiddenWithoutRight } from '@/lib/admin-menu'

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

/** `admin.hidden` der Einstellungsseiten (Issue #338): sichtbar nur mit dem Recht, ohne Anmeldung nie. */
test('hiddenWithoutRight: Admin sieht die Seite, ohne Anmeldung und ohne Recht ist sie verborgen', () => {
  const hidden = hiddenWithoutRight('settings.manage')
  assert.equal(hidden({ user: { roles: ['admin'] } }), false)
  assert.equal(hidden({ user: { roles: ['servicedesk'], matrix: { servicedesk: ['incidents.read'] } } }), true)
  assert.equal(hidden({ user: { roles: ['produktmanager'] } }), true)
  assert.equal(hidden({ user: null }), true)
  assert.equal(hidden({}), true)
})

test('hiddenWithoutRight: eine eigene Rolle mit dem Recht sieht die Seite', () => {
  const hidden = hiddenWithoutRight('settings.manage')
  assert.equal(hidden({ user: { roles: ['betrieb'], matrix: { betrieb: ['settings.manage'] } } }), false)
  assert.equal(hidden({ user: { roles: ['betrieb'], matrix: { betrieb: ['report.view'] } } }), true)
})

/** Issue #405: Payload reicht `admin.hidden` den Benutzer mit aufgelösten Rollen, aber ohne das virtuelle Feld `matrix`. */
test('hiddenWithoutRight: ohne Feld matrix zählen die Rechte der aufgelösten Rollen', () => {
  const hidden = hiddenWithoutRight('media.manage')
  const doc = (id: string, rights: string[]) => ({ id, name: id, rights })
  assert.equal(hidden({ user: { roles: [doc('servicedesk', ['incidents.read', 'media.manage'])] } }), false)
  assert.equal(hidden({ user: { roles: [doc('produktmanager', ['incidents.read'])] } }), true)
  assert.equal(hidden({ user: { roles: [doc('servicedesk', ['incidents.read']), doc('betrieb', ['media.manage'])] } }), false)
})

test('hiddenWithoutRight: Rollen nur als Kennung ohne Feld matrix geben kein Recht', () => {
  assert.equal(hiddenWithoutRight('media.manage')({ user: { roles: ['servicedesk'] } }), true)
})
