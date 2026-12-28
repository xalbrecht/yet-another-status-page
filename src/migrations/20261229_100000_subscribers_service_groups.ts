import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Die Dienstgruppenwahl der Abonnenten heißt jetzt `serviceGroups` (Issue #439): `groups` bezeichnet wie im Original die
// Abonnentengruppen. Es ändert sich nur der Name des Felds in den Verknüpfungszeilen, die Wahl bleibt erhalten.
// Zurückrollen: erst `payload migrate:down`, dann das alte Image starten. Ohne diesen Schritt findet das alte Image die
// Auswahl nicht (Abonnenten mit Auswahl erhalten keine Meldung mit Gruppenbezug), und beim Löschen einer Dienstgruppe
// stellt es sie auf „alle Dienstgruppen“ um.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   UPDATE "subscribers_rels" SET "path" = 'serviceGroups' WHERE "path" = 'groups';`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   UPDATE "subscribers_rels" SET "path" = 'groups' WHERE "path" = 'serviceGroups';`)
}
