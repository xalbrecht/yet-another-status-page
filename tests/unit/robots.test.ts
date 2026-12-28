import { test } from 'node:test'
import assert from 'node:assert/strict'
import { indexingAllowed, robotsHeaders } from '@/lib/robots'

/** Suchmaschinen dürfen die Seite indexieren, solange der Haken nicht ausdrücklich aus ist (#437). */
test('nicht gesetzt oder an: Aufnahme erlaubt, keine Kopfzeile', () => {
  for (const settings of [{}, { searchIndexing: null }, { searchIndexing: true }]) {
    assert.equal(indexingAllowed(settings), true)
    assert.deepEqual(robotsHeaders(settings), {})
  }
})

test('aus: keine Aufnahme, Kopfzeile noindex', () => {
  assert.equal(indexingAllowed({ searchIndexing: false }), false)
  assert.deepEqual(robotsHeaders({ searchIndexing: false }), { 'X-Robots-Tag': 'noindex, nofollow' })
})
