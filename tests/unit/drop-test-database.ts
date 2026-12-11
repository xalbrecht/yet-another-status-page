import type pg from 'pg'

/**
 * Löscht eine Wegwerf-Datenbank eines Tests (Issue #379). `pool.end()` kehrt zurück, bevor der Server die Abmeldung verarbeitet
 * hat. Ein sofortiges `drop database … with (force)` beendet die Verbindung dann gewaltsam, und der Client meldet den Fehler ohne
 * Empfänger. Deshalb zuerst warten, bis keine Verbindung mehr besteht (höchstens `waitMs`), `with (force)` bleibt als Rückfall.
 */
export async function dropTestDatabase(admin: pg.Client, name: string, waitMs = 1000): Promise<void> {
  const deadline = Date.now() + waitMs
  while (Date.now() < deadline) {
    const open = await admin.query('select 1 from pg_stat_activity where datname = $1', [name])
    if (open.rowCount === 0) break
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  await admin.query(`drop database if exists "${name}" with (force)`)
}
