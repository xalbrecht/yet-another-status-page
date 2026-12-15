import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TICKER_MAX_LENGTH, TICKER_STATIC_MAX, environmentOf, safeTickerLink, tickerFor, tickerKey, type TickerData } from '../../src/lib/ticker'

// Laufband (Issue #398): Auswahl der Seiten, Zeitfenster, Dauer und Link als reine Logik
const NOW = new Date('2026-12-15T10:00:00Z')
const LONG = 'Tagesmeldung: Heute von 18:00 bis 20:00 Uhr Wartung am Mailsystem. Die Zustellung kann sich verzögern.'
const on = (extra: TickerData = {}): TickerData => ({ enabled: true, text: LONG, ...extra })

test('ohne Einstellung, ausgeschaltet oder ohne Text erscheint nichts', () => {
  assert.equal(tickerFor(null, 'home', NOW), null)
  assert.equal(tickerFor({}, 'home', NOW), null)
  assert.equal(tickerFor({ enabled: false, text: LONG }, 'home', NOW), null)
  assert.equal(tickerFor({ enabled: true, text: '   ' }, 'home', NOW), null)
  assert.equal(tickerFor({ enabled: true, text: null }, 'home', NOW), null)
})

test('fehlende Werte gelten als Vorgabe: Information, normal, schließbar, alle Seiten', () => {
  for (const page of ['home', 'incident', 'history', 'admin'] as const) {
    const v = tickerFor(on(), page, NOW)
    assert.ok(v)
    assert.equal(v.style, 'info')
    assert.equal(v.speed, 'normal')
    assert.equal(v.dismissible, true)
  }
})

test('ein ausgeschaltetes Häkchen blendet das Laufband nur auf dieser Seitenart aus', () => {
  const s = on({ showOnHome: true, showOnIncident: false, showOnHistory: true, showOnAdmin: false })
  assert.ok(tickerFor(s, 'home', NOW))
  assert.equal(tickerFor(s, 'incident', NOW), null)
  assert.ok(tickerFor(s, 'history', NOW))
  assert.equal(tickerFor(s, 'admin', NOW), null)
})

test('das Zeitfenster gilt von und bis einschließlich der Grenzen', () => {
  const s = on({ showFrom: '2026-12-15T10:00:00Z', showUntil: '2026-12-15T12:00:00Z' })
  assert.equal(tickerFor(s, 'home', new Date('2026-12-15T09:59:59Z')), null)
  assert.ok(tickerFor(s, 'home', new Date('2026-12-15T10:00:00Z')))
  assert.ok(tickerFor(s, 'home', new Date('2026-12-15T12:00:00Z')))
  assert.equal(tickerFor(s, 'home', new Date('2026-12-15T12:00:01Z')), null)
})

test('ein offenes Zeitfenster gilt dauerhaft, ein ungültiges Datum zählt als leer', () => {
  assert.ok(tickerFor(on({ showFrom: '2026-12-01T00:00:00Z' }), 'home', NOW))
  assert.ok(tickerFor(on({ showUntil: '2027-01-01T00:00:00Z' }), 'home', NOW))
  assert.ok(tickerFor(on({ showFrom: 'kein Datum', showUntil: '' }), 'home', NOW))
})

test('kurze Texte laufen nicht, lange laufen mit Dauer nach Geschwindigkeit', () => {
  const short = 'x'.repeat(TICKER_STATIC_MAX)
  assert.equal(tickerFor(on({ text: short }), 'home', NOW)?.running, false)
  const long = 'x'.repeat(TICKER_STATIC_MAX + 1)
  assert.equal(tickerFor(on({ text: long }), 'home', NOW)?.running, true)

  const text = 'x'.repeat(100)
  // Breite einer Wiederholung: 100 Zeichen mal 8 Pixel plus 96 Pixel Abstand = 896 Pixel. Eine Hälfte des Bandes füllt
  // mindestens 2560 Pixel, das sind drei Wiederholungen (2688 Pixel). Dauer = Pixel der Hälfte durch Pixel je Sekunde.
  assert.equal(tickerFor(on({ text, speed: 'normal' }), 'home', NOW)?.copies, 3)
  assert.equal(tickerFor(on({ text, speed: 'slow' }), 'home', NOW)?.duration, 67.2)
  assert.equal(tickerFor(on({ text, speed: 'normal' }), 'home', NOW)?.duration, 38.4)
  assert.equal(tickerFor(on({ text, speed: 'fast' }), 'home', NOW)?.duration, 24.4)
  // Der längste Text (2336 Pixel) braucht zwei Wiederholungen je Hälfte, mindestens ist es eine
  assert.equal(tickerFor(on({ text: 'x'.repeat(TICKER_MAX_LENGTH) }), 'home', NOW)?.copies, 2)
})

test('unbekannter Stil und unbekannte Geschwindigkeit fallen auf die Vorgabe zurück', () => {
  const v = tickerFor(on({ style: 'bunt', speed: 'rasend' }), 'home', NOW)
  assert.equal(v?.style, 'info')
  assert.equal(v?.speed, 'normal')
})

test('Zeilenumbrüche im Text werden zu Leerzeichen, der Text auf die Höchstlänge begrenzt', () => {
  assert.equal(tickerFor(on({ text: 'Zeile eins\nZeile  zwei' }), 'home', NOW)?.text, 'Zeile eins Zeile zwei')
  assert.equal(tickerFor(on({ text: 'a'.repeat(TICKER_MAX_LENGTH + 50) }), 'home', NOW)?.text.length, TICKER_MAX_LENGTH)
})

test('nur http, https und Pfade der eigenen Seite sind erlaubte Links', () => {
  assert.equal(safeTickerLink('https://example.org/a'), 'https://example.org/a')
  assert.equal(safeTickerLink('http://example.org'), 'http://example.org')
  assert.equal(safeTickerLink(' /help/lesen '), '/help/lesen')
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', '//evil.example', '/\\evil.example/x', '/\\/evil.example', 'ftp://example.org', 'example.org', '', '   ', null, undefined]) {
    assert.equal(safeTickerLink(bad), null, String(bad))
  }
  assert.equal(tickerFor(on({ link: 'javascript:alert(1)' }), 'home', NOW)?.link, null)
  assert.equal(tickerFor(on({ link: 'https://example.org' }), 'home', NOW)?.link, 'https://example.org')
})

test('der Schlüssel ändert sich mit dem Text, damit ein neuer Text wieder erscheint', () => {
  const a = tickerKey('Text A', 'info')
  assert.equal(a, tickerKey('Text A', 'info'))
  assert.notEqual(a, tickerKey('Text B', 'info'))
  assert.notEqual(a, tickerKey('Text A', 'warn'))
  assert.match(a, /^[a-z0-9]+$/)
  assert.equal(tickerFor(on(), 'home', NOW)?.key, tickerKey(LONG, 'info'))
})

test('die Kennzeichnung der Umgebung gilt unabhängig von Schalter, Text und Zeitfenster', () => {
  assert.equal(environmentOf(null), null)
  assert.equal(environmentOf({}), null)
  assert.equal(environmentOf({ environment: 'none' }), null)
  assert.equal(environmentOf({ environment: 'prod' }), null)
  assert.equal(environmentOf({ environment: 'test', enabled: false }), 'test')
  assert.equal(environmentOf({ environment: 'dev', showUntil: '2020-01-01T00:00:00Z' }), 'dev')
})
