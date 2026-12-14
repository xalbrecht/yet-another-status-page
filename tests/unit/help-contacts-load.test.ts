import { test } from 'node:test'
import assert from 'node:assert/strict'
import { contactContext } from '@/lib/help/contacts-load'

/** Issue #384: Die Einstellungen liefern die Zeilen roh. Der Loader macht daraus den Kontext der Hilfe. */
const t = (key: string) => `T:${key}`

test('Ohne Liste, mit null und mit leerer Liste: keine Kontakte', () => {
  for (const settings of [{}, { helpContacts: null }, { helpContacts: [] }]) {
    assert.deepEqual(contactContext(settings, t).contacts, [])
  }
})

test('Texte kommen aus dem Übersetzer', () => {
  assert.deepEqual(contactContext({}, t).labels, {
    heading: 'T:help.contacts',
    email: 'T:help.contactEmail',
    phone: 'T:help.contactPhone',
    internal: 'T:help.contactInternal',
  })
})

test('Zeilen ohne Bezeichnung entfallen, die Reihenfolge bleibt', () => {
  const ctx = contactContext(
    { helpContacts: [{ label: 'B', visibility: 'public', name: 'x' }, { label: '  ', visibility: 'public', name: 'y' }, { label: 'A', visibility: 'internal', email: 'a@example.org' }] },
    t,
  )
  assert.deepEqual(ctx.contacts.map((c) => c.label), ['B', 'A'])
})

test('Unbekannte oder fehlende Sichtbarkeit gilt als intern', () => {
  const ctx = contactContext({ helpContacts: [{ label: 'A', name: 'x' }, { label: 'B', name: 'y', visibility: 'sonst' }, { label: 'C', name: 'z', visibility: 'public' }] }, t)
  assert.deepEqual(ctx.contacts.map((c) => c.visibility), ['internal', 'internal', 'public'])
})
