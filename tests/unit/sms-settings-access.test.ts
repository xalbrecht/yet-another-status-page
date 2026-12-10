import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import type { Payload } from 'payload'
import { SmsSettings } from '@/globals/SmsSettings'
import { clearMatrixCache } from '@/lib/rights-store'

// Die SMS-Einstellungen enthalten Twilio-Konto und Absender. Ohne Recht liest sie niemand über die Schnittstelle (Issue #358).
// Server-Code liest über die lokale API ohne Zugriffsprüfung und bleibt unberührt.
type AccessFn = (args: never) => unknown
const read = (user: object | null) => {
  const payload = { find: async () => ({ docs: [] }) } as unknown as Payload
  return (SmsSettings.access!.read as unknown as AccessFn)({ req: { user, payload } } as never)
}

beforeEach(() => clearMatrixCache())

const withTestMode = async (value: string | undefined, fn: () => unknown) => {
  const before = process.env.PAYLOAD_PUBLIC_ALLOW_WRITES
  if (value === undefined) delete process.env.PAYLOAD_PUBLIC_ALLOW_WRITES
  else process.env.PAYLOAD_PUBLIC_ALLOW_WRITES = value
  try {
    return await fn()
  } finally {
    if (before === undefined) delete process.env.PAYLOAD_PUBLIC_ALLOW_WRITES
    else process.env.PAYLOAD_PUBLIC_ALLOW_WRITES = before
  }
}

test('SMS-Einstellungen: anonym nicht lesbar', async () => {
  await withTestMode(undefined, async () => assert.equal(await read(null), false))
})

test('SMS-Einstellungen: ServiceDesk und Produktmanager lesen sie nicht, Admin schon', async () => {
  await withTestMode(undefined, async () => {
    assert.equal(await read({ id: 1, roles: ['admin'] }), true)
    assert.equal(await read({ id: 2, roles: ['servicedesk'] }), false)
    assert.equal(await read({ id: 3, roles: ['produktmanager'] }), false)
  })
})
