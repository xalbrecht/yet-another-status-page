import { test } from 'node:test'
import assert from 'node:assert/strict'
import { legendFor } from '../../src/lib/legend'

// Legende der Störungsstufen (Issue #349): Platz und Seiten
test('ohne gespeicherte Einstellung gilt die Karte auf allen drei Seitenarten', () => {
  for (const page of ['home', 'incident', 'history'] as const) {
    assert.equal(legendFor(null, page), 'card')
    assert.equal(legendFor({}, page), 'card')
    assert.equal(legendFor({ legendPlacement: null, legendOnHome: null }, page), 'card')
  }
})

test('ein ausgeschaltetes Häkchen blendet die Legende nur auf dieser Seitenart aus', () => {
  const s = { legendPlacement: 'compact', legendOnHome: true, legendOnIncident: false, legendOnHistory: true }
  assert.equal(legendFor(s, 'home'), 'compact')
  assert.equal(legendFor(s, 'incident'), null)
  assert.equal(legendFor(s, 'history'), 'compact')
})

test('alle drei Häkchen aus: die Legende erscheint nirgends', () => {
  const s = { legendPlacement: 'card', legendOnHome: false, legendOnIncident: false, legendOnHistory: false }
  for (const page of ['home', 'incident', 'history'] as const) assert.equal(legendFor(s, page, true), null)
})

test('die Box in der rechten Spalte gilt nur mit rechter Spalte, sonst die Karte', () => {
  const s = { legendPlacement: 'side' }
  assert.equal(legendFor(s, 'home', true), 'side')
  assert.equal(legendFor(s, 'home', false), 'card')
  assert.equal(legendFor(s, 'incident', true), 'side')
  assert.equal(legendFor(s, 'incident'), 'card')
  assert.equal(legendFor(s, 'history'), 'card')
})

test('ein unbekannter Wert fällt auf die Karte zurück', () => {
  assert.equal(legendFor({ legendPlacement: 'oben' }, 'home', true), 'card')
})
