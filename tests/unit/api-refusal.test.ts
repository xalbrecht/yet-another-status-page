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

test('ein einfacher APIError verliert bei leerem Klassennamen seine Meldung (Ursache)', () => {
  const body = withMinifiedClassName(() => formatErrors(new APIError('Grund', 409)))
  assert.equal(body.errors[0].message, 'An unknown error occurred.')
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
