import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyStatusLabels, statusLabelKey } from '@/core/labels'
import { translatorsFor } from '@/lib/i18n/translators'

const base = translatorsFor('de')

test('ohne eigene Namen bleiben die Übersetzer unverändert', () => {
  assert.equal(applyStatusLabels(base, null), base)
  assert.equal(applyStatusLabels(base, undefined), base)
  assert.equal(applyStatusLabels(base, { service: { operational: null, degraded: '' } }), base)
})

test('ein Name aus Leerzeichen gilt nicht', () => {
  const own = applyStatusLabels(base, { service: { operational: '   ' } })
  assert.equal(own.t('status.operational'), base.t('status.operational'))
})

test('eigene Namen ersetzen die Texte der Sprachdatei', () => {
  const own = applyStatusLabels(base, {
    service: { degraded: ' Langsam ' },
    incident: { ongoing: 'Offen' },
    maintenance: { upcoming: 'Angekündigt' },
  })
  assert.equal(own.t('status.degraded'), 'Langsam')
  assert.equal(own.t('incident.ongoing'), 'Offen')
  assert.equal(own.t('maintenance.upcoming'), 'Angekündigt')
  assert.equal(own.dictionary['status.degraded'], 'Langsam')
  assert.equal(own.lang, base.lang)
  // Das zwischengespeicherte Wörterbuch der Sprache bleibt, wie es ist
  assert.equal(base.t('status.degraded'), 'Beeinträchtigung')
})

test('fremde Schlüssel im Datensatz ändern keine anderen Texte', () => {
  const own = applyStatusLabels(base, { incident: { resolvedOn: 'x' } })
  assert.equal(own.t('incident.resolvedOn'), base.t('incident.resolvedOn'))
})

test('die Gruppe service gehört zu den Schlüsseln status.*', () => {
  assert.equal(statusLabelKey('service', 'major'), 'status.major')
  assert.equal(statusLabelKey('maintenance', 'cancelled'), 'maintenance.cancelled')
})
