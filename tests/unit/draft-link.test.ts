import { test } from 'node:test'
import assert from 'node:assert/strict'
import { draftListUrl, draftQueryUrl, draftTarget, relationField } from '../../src/lib/notifications/draft-link'

test('Feld der Verknüpfung je Sammlung', () => {
  assert.equal(relationField('incidents'), 'relatedIncident')
  assert.equal(relationField('maintenances'), 'relatedMaintenance')
})

test('Abfrage der Entwürfe: nur Status draft, nur dieser Datensatz', () => {
  const url = draftQueryUrl('maintenances', 7)
  assert.match(url, /where\[relatedMaintenance\]\[equals\]=7/)
  assert.match(url, /where\[status\]\[equals\]=draft/)
})

test('Kein Entwurf: kein Link', () => {
  assert.equal(draftTarget('incidents', 3, []), null)
})

test('Ein Entwurf: direkt in den Entwurf', () => {
  assert.equal(draftTarget('incidents', 3, [42]), '/admin/collections/notifications/42')
})

test('Mehrere Entwürfe: gefilterte Liste', () => {
  const url = draftTarget('incidents', 3, [41, 42])
  assert.equal(url, draftListUrl('incidents', 3))
  assert.match(url ?? '', /relatedIncident\]\[equals\]=3/)
})
