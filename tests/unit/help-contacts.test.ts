import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_MATRIX } from '@/lib/rights'
import {
  canSeeInternal,
  contactsMarkdown,
  expandContacts,
  hasContactMarker,
  hasInternalContacts,
  visibleContacts,
  type ContactContext,
} from '@/lib/help/contacts'
import { renderMarkdown } from '@/lib/help/render'
import type { Viewer } from '@/lib/help/store'

/** Issue #384: Kontakte der Hilfe. Besucher sehen öffentliche Einträge, Konten mit mindestens einer Rolle auch interne. */
const anon: Viewer = { kind: 'anon' }
const user = (roles: string[]): Viewer => ({ kind: 'user', user: { roles }, matrix: DEFAULT_MATRIX })

const labels = { heading: 'Ansprechstellen', email: 'E-Mail', phone: 'Telefon', internal: 'intern' }
const ctx: ContactContext = {
  labels,
  contacts: [
    { label: 'Fragen zur Statusseite', name: 'Servicedesk Beispiel', email: 'status@example.org', visibility: 'public' },
    { label: 'Störung melden', phone: '+49 000 0000-100', note: 'Rund um die Uhr', visibility: 'public' },
    { label: 'Ansprechpartner Pflege', name: 'Max Mustermann', visibility: 'internal' },
  ],
}
const MARKER = '<!-- kontakte -->'

test('Sichtbarkeit: anonym und Konto ohne Rolle nur öffentlich, Konto mit Rolle alles', () => {
  assert.equal(canSeeInternal(anon), false)
  assert.equal(canSeeInternal(user([])), false)
  assert.equal(canSeeInternal(user(['servicedesk'])), true)
  assert.deepEqual(visibleContacts(ctx, anon).map((c) => c.label), ['Fragen zur Statusseite', 'Störung melden'])
  assert.deepEqual(visibleContacts(ctx, user([])).length, 2)
  assert.equal(visibleContacts(ctx, user(['produktmanager'])).length, 3)
})

test('hasInternalContacts: nur mit einem internen Eintrag', () => {
  assert.equal(hasInternalContacts(ctx), true)
  assert.equal(hasInternalContacts({ labels, contacts: [ctx.contacts[0]] }), false)
  assert.equal(hasInternalContacts(undefined), false)
})

test('Markdown für Besucher: Überschrift, öffentliche Einträge, kein interner Name', () => {
  const md = contactsMarkdown(ctx, anon)
  assert.match(md, /^## Ansprechstellen/)
  assert.ok(md.includes('Fragen zur Statusseite') && md.includes('Störung melden'))
  assert.ok(!md.includes('Mustermann') && !md.includes('Ansprechpartner Pflege'))
})

test('Markdown für ein Konto: interner Eintrag mit Kennzeichnung', () => {
  const md = contactsMarkdown(ctx, user(['admin']))
  assert.ok(md.includes('Mustermann'))
  assert.match(md, /Ansprechpartner Pflege \\\(intern\\\)|Ansprechpartner Pflege \(intern\)/)
})

test('Nichts sichtbar: leerer Text, auch ohne Überschrift', () => {
  assert.equal(contactsMarkdown({ labels, contacts: [] }, anon), '')
  assert.equal(contactsMarkdown({ labels, contacts: [ctx.contacts[2]] }, anon), '')
})

test('Markdown-Zeichen in den Daten werden Text, keine Auszeichnung und kein Link', () => {
  const evil: ContactContext = {
    labels,
    contacts: [{ label: '*Titel*', name: '*fett* [x](https://evil.example) <b>b</b>', note: 'Zeile eins\n# Zeile zwei', visibility: 'public' }],
  }
  const html = renderMarkdown(contactsMarkdown(evil, anon), { assetUrl: String })
  assert.ok(!html.includes('<strong>') && !html.includes('<em>'))
  assert.ok(!html.includes('evil.example"') && !html.includes('<b>'))
  assert.equal((html.match(/<h2/g) ?? []).length, 1)
  assert.equal((html.match(/<h3/g) ?? []).length, 1)
})

test('E-Mail: gültige Adresse wird mailto-Link, ungültige bleibt Text', () => {
  const html = (email: string) => renderMarkdown(contactsMarkdown({ labels, contacts: [{ label: 'A', email, visibility: 'public' }] }, anon), { assetUrl: String })
  const good = html('status@example.org')
  assert.ok(good.includes('href="mailto:status@example.org"'), good)
  const bad = html('x@y.z)<')
  assert.ok(!bad.includes('<a '), bad)
  assert.ok(!html('a b@x.org').includes('<a '))
})

test('Markierung: Zeile wird ersetzt, der Rest bleibt', () => {
  const out = expandContacts(`Vorher\n\n${MARKER}\n\nNachher`, ctx, anon)
  assert.ok(out.startsWith('Vorher\n\n## Ansprechstellen'))
  assert.ok(out.endsWith('\n\nNachher'))
  assert.ok(!out.includes('kontakte'))
  assert.ok(expandContacts('A\n  <!--kontakte-->  \nB', ctx, anon).includes('## Ansprechstellen'))
})

test('Ohne Kontext oder ohne sichtbaren Eintrag entfällt die Markierung', () => {
  for (const out of [expandContacts(`A\n\n${MARKER}\n\nB`, undefined, anon), expandContacts(`A\n\n${MARKER}\n\nB`, { labels, contacts: [ctx.contacts[2]] }, anon)]) {
    assert.ok(!out.includes('<!--') && !out.includes('Ansprechstellen'))
    assert.ok(out.startsWith('A') && out.trimEnd().endsWith('B'))
  }
})

test('Markierung im Codeblock oder mitten in der Zeile bleibt unverändert', () => {
  const fenced = ['```', MARKER, '```'].join('\n')
  assert.equal(expandContacts(fenced, ctx, anon), fenced)
  const tilde = ['~~~', MARKER, '~~~'].join('\n')
  assert.equal(expandContacts(tilde, ctx, anon), tilde)
  const inline = `Text ${MARKER} Text`
  assert.equal(expandContacts(inline, ctx, anon), inline)
  assert.equal(hasContactMarker(fenced), false)
  assert.equal(hasContactMarker(inline), false)
  assert.equal(hasContactMarker(`A\n${MARKER}\nB`), true)
})

/** Befunde des Reviews (Issue #384). */
test('E-Mail mit ?, & oder # wird kein Link (kein vorbelegter Betreff)', () => {
  for (const email of ['a?subject=hi&body=x@example.org', 'a#b@example.org']) {
    const html = renderMarkdown(contactsMarkdown({ labels, contacts: [{ label: 'A', email, visibility: 'public' }] }, anon), { assetUrl: String })
    assert.ok(!html.includes('<a '), html)
  }
})

test('Zaun: eine Zeile mit Info-Text schließt keinen Codeblock', () => {
  const md = ['```', '```text', MARKER, '```'].join('\n')
  assert.equal(expandContacts(md, ctx, anon), md)
  assert.equal(hasContactMarker(md), false)
})

test('Zaun: Inline-Code am Zeilenanfang öffnet keinen Codeblock', () => {
  const md = ['```x``` ist Inline-Code', '', MARKER].join('\n')
  assert.ok(expandContacts(md, ctx, anon).includes('## Ansprechstellen'))
  assert.equal(hasContactMarker(md), true)
})

test('Ohne sichtbaren Eintrag bleiben Leerzeilen in Codeblöcken der Seite unverändert', () => {
  const md = ['```', 'a', '', '', '', 'b', '```', '', MARKER, '', 'Schluss'].join('\n')
  const out = expandContacts(md, undefined, anon)
  assert.ok(out.includes('a\n\n\n\nb'))
  assert.ok(!out.includes('<!--'))
  assert.ok(!/\n{3,}Schluss/.test(out), JSON.stringify(out))
})

test('Der Abschnitt steht von Leerzeilen umgeben, auch wenn die Markierung keine hat', () => {
  // Ohne Leerzeile danach würde „Weiter“ am letzten Kontakt hängen, und `---` machte die Kontaktzeile zur Überschrift
  const html = renderMarkdown(expandContacts(`Davor\n${MARKER}\nWeiter\n---\n`, ctx, anon), { assetUrl: String })
  assert.ok(html.includes('<p>Davor</p>'), html)
  assert.ok(html.includes('>Weiter</h2>'), html)
  assert.ok(!/<h2[^>]*>[^<]*Servicedesk/.test(html), html)
})

test('Windows-Zeilenenden: die Markierung wird erkannt', () => {
  const out = expandContacts(`A\r\n\r\n${MARKER}\r\n\r\nB`, ctx, anon)
  assert.ok(out.includes('## Ansprechstellen') && !out.includes('<!--'))
})
