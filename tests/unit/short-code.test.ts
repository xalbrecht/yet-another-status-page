import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isBlockedFor, isShortCode, releaseVerdict, type ShortCodeRow } from '@/lib/short-code'
import { can, scopeAllowsRight } from '@/lib/rights'
import type { RoleUser } from '@/lib/roles'

// Kürzel am Dienst (Issue #421)
test('isShortCode: genau 4 Zeichen aus A–Z und 0–9', () => {
  for (const ok of ['ABCD', '0000', 'A1B2']) assert.equal(isShortCode(ok), true, ok)
  for (const bad of ['abcd', 'AB1', 'ABCDE', 'AB-1', ' ABCD', 'ABCD\n', 'ÄBCD', '', null, undefined, 1234]) {
    assert.equal(isShortCode(bad), false, JSON.stringify(bad))
  }
})

const row = (id: number, code: string, service: number | null, action: ShortCodeRow['action']): ShortCodeRow => ({ id, code, service, action })

test('isBlockedFor: nach Vergeben und Entfernen nur für andere Dienste gesperrt', () => {
  const assigned = [row(1, 'ABCD', 7, 'assigned')]
  const removed = [...assigned, row(2, 'ABCD', 7, 'removed')]
  for (const rows of [assigned, removed]) {
    assert.equal(isBlockedFor('ABCD', 8, rows), true)
    assert.equal(isBlockedFor('ABCD', 7, rows), false)
  }
})

test('isBlockedFor: nach der Freigabe und ohne Zeilen ist niemand gesperrt', () => {
  // Reihenfolge der Liste egal: es zählt die höchste id
  const released = [row(3, 'ABCD', null, 'released'), row(1, 'ABCD', 7, 'assigned'), row(2, 'ABCD', 7, 'removed')]
  assert.equal(isBlockedFor('ABCD', 8, released), false)
  assert.equal(isBlockedFor('ABCD', 8, []), false)
  assert.equal(isBlockedFor('ABCD', 8, [row(1, 'WXYZ', 7, 'assigned')]), false)
})

test('releaseVerdict', () => {
  const removed = [row(1, 'ABCD', 7, 'assigned'), row(2, 'ABCD', 7, 'removed')]
  assert.equal(releaseVerdict('ABCD', null, removed), 'ok')
  assert.equal(releaseVerdict('ABCD', 7, removed), 'held')
  assert.equal(releaseVerdict('WXYZ', null, removed), 'unknown')
  assert.equal(releaseVerdict('ABCD', null, [...removed, row(3, 'ABCD', null, 'released')]), 'already-released')
})

test('Recht services.shortcode.write: Produktmanager nur im eigenen Bereich, ServiceDesk nicht', () => {
  const pm: RoleUser = { roles: ['produktmanager'], assignments: [{ role: 'produktmanager', areas: ['g2'] }] }
  const desk: RoleUser = { roles: ['servicedesk'], assignments: [{ role: 'servicedesk', areas: ['all'] }] }
  const areas = { g2: [2] }
  assert.equal(scopeAllowsRight(pm, 'services.shortcode.write', [2], 'all', undefined, areas), true)
  assert.equal(scopeAllowsRight(pm, 'services.shortcode.write', [1], 'all', undefined, areas), false)
  assert.equal(can(desk, 'services.shortcode.write'), false)
  assert.equal(can({ roles: ['admin'] }, 'services.shortcode.write'), true)
})
