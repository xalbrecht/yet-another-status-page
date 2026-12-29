import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Kürzel am Dienst (Issue #421): Spalte mit eindeutigem Index, Protokoll `short_code_entries` und das Recht
// `services.shortcode.write` für die gespeicherte Rolle Produktmanager. Admin hat ohnehin alle Rechte.
// Zurückrollen: erst `payload migrate:down`, dann das alte Image starten. Das alte Image kennt das Recht nicht und lehnt
// sonst das Speichern der Rolle Produktmanager ab.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "services" ADD COLUMN "short_code" varchar;
   CREATE UNIQUE INDEX "services_short_code_idx" ON "services" USING btree ("short_code");

   CREATE TYPE "public"."enum_short_code_entries_action" AS ENUM('assigned', 'removed', 'released');
   CREATE TABLE "short_code_entries" (
   	"id" serial PRIMARY KEY NOT NULL,
   	"code" varchar NOT NULL,
   	"service" numeric,
   	"service_name" varchar,
   	"action" "enum_short_code_entries_action" NOT NULL,
   	"user_id" numeric,
   	"user_name" varchar,
   	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
   	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
   );
   CREATE INDEX "short_code_entries_code_idx" ON "short_code_entries" USING btree ("code");
   CREATE INDEX "short_code_entries_service_idx" ON "short_code_entries" USING btree ("service");
   CREATE INDEX "short_code_entries_updated_at_idx" ON "short_code_entries" USING btree ("updated_at");
   CREATE INDEX "short_code_entries_created_at_idx" ON "short_code_entries" USING btree ("created_at");

   ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "short_code_entries_id" integer;
   ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_short_code_entries_fk" FOREIGN KEY ("short_code_entries_id") REFERENCES "public"."short_code_entries"("id") ON DELETE cascade ON UPDATE no action;
   CREATE INDEX "payload_locked_documents_rels_short_code_entries_id_idx" ON "payload_locked_documents_rels" USING btree ("short_code_entries_id");

   INSERT INTO "roles_texts" ("order", "parent_id", "path", "text")
     SELECT COALESCE((SELECT max("order") FROM "roles_texts" WHERE "parent_id" = 'produktmanager' AND "path" = 'rights'), 0) + 1, 'produktmanager', 'rights', 'services.shortcode.write'
     WHERE EXISTS (SELECT 1 FROM "roles" WHERE "id" = 'produktmanager')
       AND NOT EXISTS (SELECT 1 FROM "roles_texts" WHERE "parent_id" = 'produktmanager' AND "path" = 'rights' AND "text" = 'services.shortcode.write');`)
}

// Kürzel und Protokoll gehen verloren.
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DELETE FROM "roles_texts" WHERE "path" = 'rights' AND "text" = 'services.shortcode.write';
   ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "short_code_entries_id";
   DROP TABLE "short_code_entries" CASCADE;
   DROP TYPE "public"."enum_short_code_entries_action";
   DROP INDEX "services_short_code_idx";
   ALTER TABLE "services" DROP COLUMN "short_code";`)
}
