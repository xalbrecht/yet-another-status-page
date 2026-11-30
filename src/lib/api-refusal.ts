import { APIError } from 'payload'

/**
 * Abgelehnte Aktion mit Grund (HTTP 409), z. B. Löschen eines aktiven Dienstes (Issue #304).
 *
 * Der Name wird ausdrücklich gesetzt: Payload setzt ihn aus dem Klassennamen, der im Produktionsbau leer ist.
 * `formatErrors` verwirft die Meldung eines Fehlers ohne `data` und ohne Namen und antwortet mit
 * „An unknown error occurred.“, so beim Einzellöschen über `DELETE /api/<sammlung>/<id>`.
 */
export function refusal(message: string): APIError {
  const error = new APIError(message, 409)
  error.name = 'APIError'
  return error
}
