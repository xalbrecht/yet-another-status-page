import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildThemeCss, hexToHslTriplet, isHexColor, readableForeground, themeDefaults } from '@/lib/theme'

// Fälle aus src/lib/theme.test.ts des Originals v1.0.0, auf node:test umgeschrieben.

test('prüft Hex-Farben', () => {
  assert.equal(isHexColor('#2563eb'), true)
  assert.equal(isHexColor('#abc'), true)
  assert.equal(isHexColor('2563eb'), false)
  assert.equal(isHexColor('red; } body { display: none'), false)
})

test('wandelt Hex in die HSL-Werte der CSS-Variablen um', () => {
  assert.equal(hexToHslTriplet('#ffffff'), '0 0% 100%')
  assert.equal(hexToHslTriplet('#000'), '0 0% 0%')
  assert.equal(hexToHslTriplet('#2563eb'), '221 83% 53%')
})

test('wählt eine lesbare Textfarbe', () => {
  assert.equal(readableForeground('#2563eb'), '0 0% 100%')
  assert.equal(readableForeground('#fde047'), '220 20% 10%')
})

test('erzeugt ohne Einstellungen kein CSS', () => {
  assert.equal(buildThemeCss({}), '')
  assert.equal(buildThemeCss({ accentColor: 'not-a-color', customCss: '  ' }), '')
})

test('setzt die Variablen der Akzentfarbe', () => {
  assert.ok(buildThemeCss({ accentColor: '#2563eb' }).includes(':root:where(:not(.dark)){--primary:221 83% 53%'))
  assert.match(buildThemeCss({ accentColorDark: '#60a5fa' }), /^\.dark\{--primary:213 94% 68%/)
})

test('gibt für die Standardfarben nichts aus', () => {
  assert.equal(buildThemeCss(themeDefaults), '')
  assert.equal(buildThemeCss({ accentColor: '#2B303B', accentColorDark: ' #eeeff1 ' }), '')
})

test('eigenes CSS kann das Style-Element nicht schließen', () => {
  const css = buildThemeCss({ customCss: 'a{color:red}</style><script>alert(1)</script>' })
  assert.ok(!css.includes('</style'))
  assert.ok(css.includes('a{color:red}'))
})
