/**
 * Umgang mit PAYLOAD_SECRET.
 *
 * Payload signiert damit Sitzungen (JWT) und verschlüsselt API-Schlüssel. Ein öffentlich bekannter Wert lässt Dritte
 * Admin-Sitzungen fälschen. Die Anwendung startet deshalb nicht, wenn das Secret fehlt oder einer der Platzhalter
 * ist, die in Compose-Dateien, Beispielen und Doku dieses Repositorys standen.
 */

/** Platzhalter, die im Repository standen und nie als Secret dienen dürfen. */
const PLACEHOLDER_SECRETS = new Set([
  'change-this-to-a-random-32-char-string',
  'default-secret-change-me',
  'your-super-secret-key-change-this-in-production',
  'your-super-secret-key-here-32ch',
  'your-development-secret-key',
  'build-time-secret',
])

/** Secrets der Entwicklungsumgebungen dieses Repositorys. In der Produktion abgelehnt. */
const DEVELOPMENT_SECRETS = new Set(['dev-secret-key-change-in-production'])

const HOW_TO_FIX = 'Generate one with `openssl rand -hex 32` and set it as the PAYLOAD_SECRET environment variable.'

export function getPayloadSecret(env: NodeJS.ProcessEnv = process.env): string {
  const secret = env.PAYLOAD_SECRET?.trim() ?? ''

  // `next build` wertet die Konfiguration aus, beantwortet aber keine Anfragen, und das Secret landet nicht im Ergebnis.
  // Dort genügt ein Ersatzwert.
  if (env.NEXT_PHASE === 'phase-production-build') {
    return secret || 'build-time-secret'
  }

  if (!secret) {
    throw new Error(`PAYLOAD_SECRET is not set. ${HOW_TO_FIX}`)
  }

  if (PLACEHOLDER_SECRETS.has(secret) || (env.NODE_ENV === 'production' && DEVELOPMENT_SECRETS.has(secret))) {
    throw new Error(`PAYLOAD_SECRET is set to a publicly known placeholder value. ${HOW_TO_FIX}`)
  }

  if (secret.length < 32) {
    console.warn('[security] PAYLOAD_SECRET is shorter than 32 characters. Use a longer random value.')
  }

  return secret
}
