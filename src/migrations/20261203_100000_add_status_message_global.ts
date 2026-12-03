import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Statusmeldung als eigenes Global (Issue #311). Die Werte werden kopiert. Die alten Spalten in `settings`
// bleiben stehen, damit ein Zurückrollen auf das vorige Image nichts verliert. Ein Folge-Issue entfernt sie.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "status_message" (
   	"id" serial PRIMARY KEY NOT NULL,
   	"maintenance_mode_enabled" boolean DEFAULT false,
   	"custom_status_message" varchar,
   	"updated_at" timestamp(3) with time zone,
   	"created_at" timestamp(3) with time zone
   );
   INSERT INTO "status_message" ("maintenance_mode_enabled", "custom_status_message", "updated_at", "created_at")
   SELECT COALESCE("maintenance_mode_enabled", false), "custom_status_message", now(), now()
   FROM "settings" ORDER BY "id" LIMIT 1;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // Rückweg: Werte zurück in die alte Zeile kopieren, dann Tabelle löschen
  await db.execute(sql`
   UPDATE "settings" SET
     "maintenance_mode_enabled" = (SELECT COALESCE("maintenance_mode_enabled", false) FROM "status_message" ORDER BY "id" LIMIT 1),
     "custom_status_message" = (SELECT "custom_status_message" FROM "status_message" ORDER BY "id" LIMIT 1)
   WHERE EXISTS (SELECT 1 FROM "status_message");
   DROP TABLE "status_message" CASCADE;`)
}
