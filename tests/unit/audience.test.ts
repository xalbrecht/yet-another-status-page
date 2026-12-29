import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyTemplateAudience, audienceIsEmpty, resolveAudience, sameAudience } from '@/lib/audience'

test('ohne Angabe oder „alle“ sind beide Listen leer', () => {
  const all = { audience: 'all', audienceGroups: [], audienceSubscribers: [] }
  assert.deepEqual(resolveAudience(undefined), all)
  assert.deepEqual(resolveAudience({}), all)
  assert.deepEqual(resolveAudience({ audience: 'all', audienceGroups: [1], audienceSubscribers: [2] }), all)
})

test('Auswahl: Kennungen aus Zahlen und Objekten, ohne Doppelte und Leerwerte', () => {
  assert.deepEqual(resolveAudience({ audience: 'selected', audienceGroups: [7, { id: 7 }, { id: 8 }, null], audienceSubscribers: null }), {
    audience: 'selected',
    audienceGroups: [7, 8],
    audienceSubscribers: [],
  })
})

test('leer ist nur eine Auswahl ohne Gruppe und ohne Abonnent', () => {
  assert.equal(audienceIsEmpty({ audience: 'selected' }), true)
  assert.equal(audienceIsEmpty({ audience: 'selected', audienceSubscribers: [3] }), false)
  assert.equal(audienceIsEmpty({ audience: 'selected', audienceGroups: [1] }), false)
  assert.equal(audienceIsEmpty({}), false)
})

test('gleiche Wahl: Reihenfolge und Schreibweise zählen nicht, „alle“ ignoriert die Listen', () => {
  assert.equal(sameAudience({ audience: 'selected', audienceGroups: [2, 1] }, { audience: 'selected', audienceGroups: [{ id: 1 }, { id: 2 }] }), true)
  assert.equal(sameAudience({}, { audience: 'all', audienceGroups: [1] }), true)
  assert.equal(sameAudience({ audience: 'selected', audienceGroups: [1] }, {}), false)
  assert.equal(sameAudience({ audience: 'selected', audienceSubscribers: [1] }, { audience: 'selected', audienceGroups: [1] }), false)
})

test('Vorlage mit Auswahl ersetzt die ganze Wahl, Vorlage mit „alle“ lässt sie stehen', () => {
  const current = { audience: 'selected' as const, audienceGroups: [1], audienceSubscribers: [9] }
  assert.deepEqual(applyTemplateAudience(current, { audience: 'all' }), current)
  assert.deepEqual(applyTemplateAudience(current, {}), current)
  assert.deepEqual(applyTemplateAudience(current, { audience: 'selected', audienceGroups: [{ id: 2 }] }), { audience: 'selected', audienceGroups: [2], audienceSubscribers: [] })
})
