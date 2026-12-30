import { test } from 'node:test'
import assert from 'node:assert/strict'
import { moreOptionsSummary } from '@/lib/more-options'

test('ohne Auswahl nennt die Kopfzeile, was der Abschnitt bietet', () => {
  assert.deepEqual(moreOptionsSummary({}, 'incidents'), { inUse: [], offers: ['who is notified'] })
  assert.deepEqual(moreOptionsSummary({}, 'maintenances').offers, ['who is notified', 'automatic start and completion'])
})

test('gesetzte Angaben stehen in der Kopfzeile', () => {
  assert.deepEqual(
    moreOptionsSummary({ audience: 'selected', autoStart: false, autoComplete: false }, 'maintenances').inUse,
    ['Notifies a chosen audience', 'No automatic start', 'No automatic completion'],
  )
})

test('die Vorgaben gelten nicht als gesetzt', () => {
  assert.deepEqual(moreOptionsSummary({ audience: 'all', autoStart: true, autoComplete: true }, 'maintenances').inUse, [])
})

// Zeitplan und Zeitgeber behandeln null wie abgewählt, die Kopfzeile muss das nennen
test('ein Schalter ohne Wert aus der Datenbank gilt als abgeschaltet', () => {
  assert.deepEqual(moreOptionsSummary({ autoStart: null, autoComplete: null }, 'maintenances').inUse, [
    'No automatic start',
    'No automatic completion',
  ])
})
