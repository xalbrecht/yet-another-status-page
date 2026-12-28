import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canUnsubscribe, mailLinksFor } from '@/lib/unsubscribe'

/** Abmeldung und Gruppenwahl per Link sind je Abonnent und global abschaltbar (#435). */
const site = 'https://status.example.test'
const all = {
  unsubscribeUrl: `${site}/unsubscribe/abc`,
  preferencesUrl: `${site}/subscription/abc`,
  oneClickUnsubscribeUrl: `${site}/api/unsubscribe/abc`,
}

test('nicht gesetzt zählt als erlaubt', () => {
  assert.equal(canUnsubscribe({}, {}), true)
  assert.equal(canUnsubscribe({ allowUnsubscribe: null }, null), true)
  assert.deepEqual(mailLinksFor({ unsubscribeToken: 'abc' }, undefined, site), all)
})

test('Haken am Abonnenten aus: keine Links', () => {
  assert.deepEqual(mailLinksFor({ unsubscribeToken: 'abc', allowUnsubscribe: false }, { unsubscribeLinks: true }, site), {})
})

test('globaler Schalter aus: keine Links, auch bei gesetztem Haken', () => {
  assert.deepEqual(mailLinksFor({ unsubscribeToken: 'abc', allowUnsubscribe: true }, { unsubscribeLinks: false }, site), {})
})

test('ohne Token kein Link, auch nicht auf /unsubscribe', () => {
  assert.deepEqual(mailLinksFor({ unsubscribeToken: null }, {}, site), {})
})
