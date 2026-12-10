import { test } from 'node:test'
import assert from 'node:assert/strict'
import { APIError, formatErrors } from 'payload'
import { refusal } from '@/lib/api-refusal'

/**
 * Issue #304: Im Produktionsbau ist der Klassenname von `APIError` durch die Minifizierung leer. `formatErrors` übernimmt die
 * Meldung eines Fehlers ohne `data` nur bei nicht leerem `name`, sonst lautet die Antwort „An unknown error occurred.“.
 * Die Tests setzen den Klassennamen leer, wie es der Produktionsbau tut. Im Entwicklungsmodus (E2E) tritt der Fehler nicht auf.
 */
const withMinifiedClassName = <T>(run: () => T): T => {
  const original = Object.getOwnPropertyDescriptor(APIError, 'name')!
  Object.defineProperty(APIError, 'name', { ...original, value: '' })
  try {
    return run()
  } finally {
    Object.defineProperty(APIError, 'name', original)
  }
}

// Payload 3.90 verlor die Meldung bei leerem Klassennamen („An unknown error occurred.“), seit 3.94 bleibt sie erhalten.
// Der Test hält den neuen Stand fest: Kehrt der Fehler zurück, schützt `refusal` weiter.
test('Payload behält die Meldung eines einfachen APIError auch bei leerem Klassennamen', () => {
  const body = withMinifiedClassName(() => formatErrors(new APIError('Grund', 409)))
  assert.equal(body.errors[0].message, 'Grund')
})

test('refusal nennt den Grund auch bei leerem Klassennamen', () => {
  const body = withMinifiedClassName(() => formatErrors(refusal('Grund')))
  assert.equal(body.errors[0].message, 'Grund')
})

test('refusal trägt Status 409 und ist öffentlich', () => {
  const error = refusal('Grund')
  assert.equal(error.status, 409)
  assert.equal(error.isPublic, true)
  assert.equal(error.message, 'Grund')
})
