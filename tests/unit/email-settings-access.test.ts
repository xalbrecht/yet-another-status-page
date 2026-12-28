import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Field } from 'payload'
import { EmailSettings } from '@/globals/EmailSettings'

/** Das Global ist öffentlich lesbar. Adressen von Mitarbeitern und SMTP-Angaben dürfen anonym nicht erscheinen. */
function find(fields: Field[], name: string): (Field & { access?: { read?: (args: unknown) => boolean | Promise<boolean> } }) | undefined {
  for (const field of fields) {
    if ('name' in field && field.name === name) return field as never
    if ('fields' in field && Array.isArray(field.fields)) {
      const inner = find(field.fields as Field[], name)
      if (inner) return inner
    }
  }
  return undefined
}

for (const name of ['unsubscribeLinks', 'reportRecipients', 'subscriberRequestTo', 'smtpHost', 'smtpPort', 'smtpSecure', 'smtpUsername', 'smtpFromAddress', 'smtpFromName', 'smtpReplyTo']) {
  test(`${name} ist anonym und ohne Rolle nicht lesbar, für Admins schon`, async () => {
    const read = find(EmailSettings.fields, name)?.access?.read
    assert.equal(typeof read, 'function', 'Feldzugriff fehlt')
    assert.equal(await read!({ req: { user: null } }), false)
    assert.equal(await read!({ req: { user: { id: 1 } } }), false)
    assert.equal(await read!({ req: { user: { id: 1, roles: ['servicedesk'] } } }), false)
    assert.equal(await read!({ req: { user: { id: 1, roles: ['admin'] } } }), true)
  })
}
