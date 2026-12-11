import { test } from 'node:test'
import assert from 'node:assert/strict'
import { faqIntro, matches, pageImages, plainText, renderMarkdown, searchEntries, splitFaq } from '@/lib/help/render'

/** Issue #366: Der Text der Hilfe kommt vom Betreiber und wird auf der öffentlichen Seite ausgeliefert. Nichts daraus darf Skript ausführen. */
const render = (md: string) => renderMarkdown(md, { assetUrl: (file) => `/api/help/asset/seite/${file}` })

test('rohes HTML erscheint als Text, nicht als Element', () => {
  const html = render('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>')
  assert.ok(!html.includes('<script'), html)
  assert.ok(!html.includes('<img src=x'), html)
  assert.ok(html.includes('&lt;script&gt;'), html)
})

test('Links: nur https, mailto, Anker und relative Ziele bekommen ein href', () => {
  for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html;base64,AAA', 'http://example.org', 'vbscript:x', '//example.org/x', 'file:///etc/passwd']) {
    assert.ok(!/href=/.test(render(`[x](${bad})`)), bad)
  }
  assert.match(render('[x](https://example.org)'), /href="https:\/\/example.org"/)
  assert.match(render('[x](mailto:a@example.org)'), /href="mailto:a@example.org"/)
  assert.match(render('[x](#abschnitt)'), /href="#abschnitt"/)
  assert.match(render('[x](andere-seite)'), /href="andere-seite"/)
})

test('externe Links öffnen in neuem Tab und tragen rel="noopener noreferrer"', () => {
  const html = render('[x](https://example.org)')
  assert.match(html, /rel="noopener noreferrer"/)
  assert.match(html, /target="_blank"/)
  assert.ok(!/target=/.test(render('[x](#a)')))
})

test('Bilder: relative Pfade laufen über assetUrl, alle anderen Quellen entfallen', () => {
  assert.match(render('![Bild](bilder/x.png)'), /src="\/api\/help\/asset\/seite\/bilder\/x\.png"/)
  assert.match(render('![Bild](./bilder/x.png)'), /src="\/api\/help\/asset\/seite\/bilder\/x\.png"/)
  for (const bad of ['data:image/png;base64,AAA', 'https://example.org/x.png', '//example.org/x.png', 'javascript:alert(1)']) {
    assert.ok(!/<img/.test(render(`![Bild](${bad})`)), bad)
  }
})

test('splitFaq trennt an Überschriften der Ebene 2, die Einleitung gehört nicht dazu', () => {
  const faq = splitFaq('Einleitung\n\n## Erste Frage?\nAntwort eins.\n\nNoch ein Absatz.\n\n### Unterpunkt\nDetail\n\n## Zweite Frage?\nAntwort zwei.\n')
  assert.deepEqual(faq.map((f) => f.question), ['Erste Frage?', 'Zweite Frage?'])
  assert.equal(faq[0].answerMd, 'Antwort eins.\n\nNoch ein Absatz.\n\n### Unterpunkt\nDetail')
  assert.equal(faq[1].answerMd, 'Antwort zwei.')
})

test('splitFaq ohne Überschrift ergibt eine leere Liste, eine ## in einem Codeblock trennt nicht', () => {
  assert.deepEqual(splitFaq('Nur Text.\n\n# Titel\n'), [])
  assert.deepEqual(splitFaq(''), [])
  const faq = splitFaq('## Frage\n```\n## kein Titel\n```\nEnde')
  assert.equal(faq.length, 1)
  assert.ok(faq[0].answerMd.includes('## kein Titel'))
})

test('plainText entfernt Auszeichnung und behält die Wörter', () => {
  const text = plainText('# Titel\n\nEin **fetter** Satz mit [Link](https://example.org) und `Code`.\n\n- Punkt eins\n- Punkt zwei\n\n![Alt-Text](bild.png)')
  for (const word of ['Titel', 'fetter', 'Link', 'Code', 'Punkt eins', 'Punkt zwei']) assert.ok(text.includes(word), word)
  assert.ok(!/[*`#\[\]()]/.test(text), text)
  assert.ok(!text.includes('https://example.org'), text)
})

test('searchEntries liefert Kennung, Titel und Klartext je Seite', () => {
  const meta = { id: 'abo', file: 'abo.md', title: 'Abonnieren', audience: 'public' as const, kind: 'page' as const }
  assert.deepEqual(searchEntries([{ meta, markdown: 'Ein **Text**.' }]), [{ id: 'abo', title: 'Abonnieren', text: 'Ein Text.' }])
})

test('matches: Teilstring ohne Beachtung der Schreibweise, Sonderzeichen wörtlich, leere Anfrage trifft alles', () => {
  const entry = { title: 'Störungen melden', text: 'Rechnung (100%) bei C:\\temp' }
  assert.equal(matches(entry, 'STÖRUNG'), true)
  assert.equal(matches(entry, 'melden'), true)
  assert.equal(matches(entry, '(100%'), true)
  assert.equal(matches(entry, '\\temp'), true)
  assert.equal(matches(entry, '(100'), true)
  assert.equal(matches(entry, '.*'), false)
  assert.equal(matches(entry, '['), false)
  assert.equal(matches(entry, 'nichts'), false)
  assert.equal(matches(entry, ''), true)
  assert.equal(matches(entry, '   '), true)
})

test('faqIntro liefert den Text vor der ersten Frage, ohne Frage den ganzen Text', () => {
  assert.equal(faqIntro('Einleitung.\n\n## Frage\nAntwort'), 'Einleitung.')
  assert.equal(faqIntro('## Frage\nAntwort'), '')
  assert.equal(faqIntro('Nur Text.'), 'Nur Text.')
})

test('pageImages nennt die relativen Bilder des Textes, ohne ./ und dekodiert, nicht die fremden Quellen', () => {
  const md = '![a](bilder/x.png) und ![b](./bilder/y%20z.png)\n\n![c](https://example.org/c.png) ![d](data:image/png;base64,AAA) ![e](//example.org/e.png)\n\n[Link](bilder/link.png)'
  assert.deepEqual(pageImages(md).sort(), ['bilder/x.png', 'bilder/y z.png'])
  assert.deepEqual(pageImages('Kein Bild'), [])
})

/** Issue #375: Randfälle der Zerlegung einer FAQ-Datei. */
test('splitFaq: eine ## mit bis zu drei Leerzeichen Einrückung ist eine Frage, mit vier ein Codeblock', () => {
  const faq = splitFaq('  ## Eingerückt\nAntwort\n\n    ## Code\nEnde')
  assert.deepEqual(faq.map((f) => f.question), ['Eingerückt'])
  assert.ok(faq[0].answerMd.includes('## Code'))
})

test('splitFaq: eine ## in einer Liste oder einem Zitat ist keine Frage', () => {
  const faq = splitFaq('## Frage\n- ## Punkt\n\n> ## Zitat\n\nEnde')
  assert.deepEqual(faq.map((f) => f.question), ['Frage'])
})

test('splitFaq: eine Setext-Überschrift der Ebene 2 ist eine Frage', () => {
  const faq = splitFaq('Einleitung\n\nWie geht das?\n-----------\nSo.\n\n## Und das?\nAuch so.')
  assert.deepEqual(faq.map((f) => f.question), ['Wie geht das?', 'Und das?'])
  assert.equal(faq[0].answerMd, 'So.')
  assert.equal(faqIntro('Einleitung\n\nWie geht das?\n-----------\nSo.'), 'Einleitung')
})

test('splitFaq: Markdown in der Frage erscheint als Klartext', () => {
  const faq = splitFaq('## Wie **ändere** ich `x` per [Link](https://example.org)?\nAntwort')
  assert.equal(faq[0].question, 'Wie ändere ich x per Link?')
})

test('splitFaq: doppelte Fragen bleiben beide erhalten', () => {
  const faq = splitFaq('## Gleich\nA\n\n## Gleich\nB')
  assert.deepEqual(faq.map((f) => f.answerMd), ['A', 'B'])
})

test('splitFaq: Zeilenenden CRLF, Schlussmarkierung und Unterüberschriften bleiben wie bisher', () => {
  const faq = splitFaq('## Frage ##\r\nAntwort\r\n\r\n### Unter\r\nDetail\r\n')
  assert.equal(faq[0].question, 'Frage')
  assert.ok(faq[0].answerMd.includes('### Unter'))
})
