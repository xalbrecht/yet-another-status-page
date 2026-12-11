import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assetContentType } from '@/lib/help/asset'

/** Issue #366: Die Bildroute liefert nur Bildformate aus, nie Skripte, HTML oder Texte des Hilfeordners. */
test('Bildendungen ergeben den passenden Typ, ohne Beachtung der Schreibweise', () => {
  assert.equal(assetContentType('a.png'), 'image/png')
  assert.equal(assetContentType('sub/a.JPG'), 'image/jpeg')
  assert.equal(assetContentType('a.jpeg'), 'image/jpeg')
  assert.equal(assetContentType('a.gif'), 'image/gif')
  assert.equal(assetContentType('a.webp'), 'image/webp')
  assert.equal(assetContentType('a.svg'), 'image/svg+xml')
})

test('alle anderen Endungen ergeben null (HTML, Skript, Markdown, JSON, ohne Endung)', () => {
  for (const file of ['a.html', 'a.js', 'a.md', 'index.json', 'a.png.html', 'png', '.png', 'a.png ', 'a.txt']) {
    assert.equal(assetContentType(file), null, file)
  }
})
