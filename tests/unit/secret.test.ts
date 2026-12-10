import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getPayloadSecret } from '@/lib/secret'

// PAYLOAD_SECRET signiert Sitzungen. Ein fehlender oder bekannter Wert lässt Dritte Admin-Sitzungen fälschen (Issue #358).
const env = (values: Record<string, string | undefined>) => values as unknown as NodeJS.ProcessEnv

test('Ohne PAYLOAD_SECRET verweigert der Start', () => {
  assert.throws(() => getPayloadSecret(env({})), /PAYLOAD_SECRET is not set/)
  assert.throws(() => getPayloadSecret(env({ PAYLOAD_SECRET: '   ' })), /PAYLOAD_SECRET is not set/)
})

test('Bekannte Platzhalter werden abgelehnt', () => {
  for (const value of [
    'change-this-to-a-random-32-char-string',
    'default-secret-change-me',
    'your-super-secret-key-change-this-in-production',
  ]) {
    assert.throws(() => getPayloadSecret(env({ PAYLOAD_SECRET: value })), /publicly known placeholder/, value)
  }
})

test('Das Entwicklungs-Secret gilt nur außerhalb der Produktion', () => {
  const dev = 'dev-secret-key-change-in-production'
  assert.equal(getPayloadSecret(env({ PAYLOAD_SECRET: dev, NODE_ENV: 'development' })), dev)
  assert.throws(() => getPayloadSecret(env({ PAYLOAD_SECRET: dev, NODE_ENV: 'production' })), /publicly known placeholder/)
})

test('Ein echter Wert wird unverändert zurückgegeben', () => {
  const secret = 'a'.repeat(64)
  assert.equal(getPayloadSecret(env({ PAYLOAD_SECRET: secret })), secret)
})

test('Beim Bauen des Images genügt ein Ersatzwert', () => {
  assert.equal(getPayloadSecret(env({ NEXT_PHASE: 'phase-production-build' })), 'build-time-secret')
  assert.equal(getPayloadSecret(env({ NEXT_PHASE: 'phase-production-build', PAYLOAD_SECRET: 'x'.repeat(40) })), 'x'.repeat(40))
})
