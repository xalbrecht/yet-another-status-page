import { test } from 'node:test'
import assert from 'node:assert/strict'
import { audienceIsEmpty, resolveAudience } from '@/lib/audience'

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
