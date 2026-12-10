/**
 * Wird einmal beim Start des Servers aufgerufen (Next.js). Prüft PAYLOAD_SECRET und startet den Zeitgeber der Wartungen.
 * Nicht beim Bauen des Images und nicht in anderen Laufzeiten als Node.js.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  if (process.env.NEXT_PHASE === 'phase-production-build') return
  // Ein fehlendes oder bekanntes Secret beendet den Start, statt erst bei der ersten Anfrage zu scheitern
  const { getPayloadSecret } = await import('./lib/secret')
  try {
    getPayloadSecret()
  } catch (error) {
    console.error(`\n[security] ${(error as Error).message}\n`)
    process.exit(1)
  }
  const { startMaintenanceTimer } = await import('./lib/maintenance/timer')
  startMaintenanceTimer()
}
