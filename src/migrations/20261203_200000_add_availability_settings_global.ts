import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Einstellungen des Verfügbarkeitsberichts als eigenes Global (Issue #312). Werte und Regeln werden kopiert, die
// Regeln samt Reihenfolge und Kennung. Die alten Spalten und die alte Regeltabelle in `settings` bleiben stehen, damit
// ein Zurückrollen auf das vorige Image nichts verliert. Ein Folge-Issue entfernt sie.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_availability_settings_report_heat_ended_style" AS ENUM('label', 'hatch');
  CREATE TYPE "public"."enum_availability_settings_report_sheet_active_style" AS ENUM('marks', 'hints');
  CREATE TYPE "public"."enum_availability_settings_classification_rules_field" AS ENUM('title', 'updates');
  CREATE TYPE "public"."enum_availability_settings_classification_rules_match" AS ENUM('contains', 'starts');
  CREATE TYPE "public"."enum_availability_settings_classification_rules_classification" AS ENUM('maintenance', 'none', 'degraded', 'partial', 'major');
  CREATE TABLE "availability_settings_classification_rules" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"field" "enum_availability_settings_classification_rules_field" DEFAULT 'title' NOT NULL,
  	"match" "enum_availability_settings_classification_rules_match" DEFAULT 'contains' NOT NULL,
  	"classification" "enum_availability_settings_classification_rules_classification" DEFAULT 'partial' NOT NULL,
  	"words" varchar NOT NULL
  );
  CREATE TABLE "availability_settings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"availability_target" numeric DEFAULT 99,
  	"report_heat_ended_style" "enum_availability_settings_report_heat_ended_style" DEFAULT 'label',
  	"report_sheet_active_style" "enum_availability_settings_report_sheet_active_style" DEFAULT 'marks',
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  ALTER TABLE "availability_settings_classification_rules" ADD CONSTRAINT "availability_settings_classification_rules_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."availability_settings"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "availability_settings_classification_rules_order_idx" ON "availability_settings_classification_rules" USING btree ("_order");
  CREATE INDEX "availability_settings_classification_rules_parent_id_idx" ON "availability_settings_classification_rules" USING btree ("_parent_id");

  INSERT INTO "availability_settings" ("availability_target", "report_heat_ended_style", "report_sheet_active_style", "updated_at", "created_at")
  SELECT "availability_target", ("report_heat_ended_style"::text)::"enum_availability_settings_report_heat_ended_style", ("report_sheet_active_style"::text)::"enum_availability_settings_report_sheet_active_style", now(), now()
  FROM "settings" ORDER BY "id" LIMIT 1;

  INSERT INTO "availability_settings_classification_rules" ("_order", "_parent_id", "id", "field", "match", "classification", "words")
  SELECT r."_order", (SELECT "id" FROM "availability_settings" ORDER BY "id" LIMIT 1), r."id",
    (r."field"::text)::"enum_availability_settings_classification_rules_field",
    (r."match"::text)::"enum_availability_settings_classification_rules_match",
    (r."classification"::text)::"enum_availability_settings_classification_rules_classification",
    r."words"
  FROM "settings_classification_rules" r
  WHERE r."_parent_id" = (SELECT "id" FROM "settings" ORDER BY "id" LIMIT 1)
    AND EXISTS (SELECT 1 FROM "availability_settings");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // Rückweg: Werte und Regeln zurück in die alten Spalten und die alte Tabelle kopieren, dann löschen
  await db.execute(sql`
   UPDATE "settings" SET
     "availability_target" = (SELECT "availability_target" FROM "availability_settings" ORDER BY "id" LIMIT 1),
     "report_heat_ended_style" = (SELECT ("report_heat_ended_style"::text)::"enum_settings_report_heat_ended_style" FROM "availability_settings" ORDER BY "id" LIMIT 1),
     "report_sheet_active_style" = (SELECT ("report_sheet_active_style"::text)::"enum_settings_report_sheet_active_style" FROM "availability_settings" ORDER BY "id" LIMIT 1)
   WHERE EXISTS (SELECT 1 FROM "availability_settings");
  DELETE FROM "settings_classification_rules" WHERE "_parent_id" = (SELECT "id" FROM "settings" ORDER BY "id" LIMIT 1);
  INSERT INTO "settings_classification_rules" ("_order", "_parent_id", "id", "field", "match", "classification", "words")
  SELECT r."_order", (SELECT "id" FROM "settings" ORDER BY "id" LIMIT 1), r."id",
    (r."field"::text)::"enum_settings_classification_rules_field",
    (r."match"::text)::"enum_settings_classification_rules_match",
    (r."classification"::text)::"enum_settings_classification_rules_classification",
    r."words"
  FROM "availability_settings_classification_rules" r
  WHERE EXISTS (SELECT 1 FROM "settings");
  DROP TABLE "availability_settings_classification_rules" CASCADE;
  DROP TABLE "availability_settings" CASCADE;
  DROP TYPE "public"."enum_availability_settings_classification_rules_classification";
  DROP TYPE "public"."enum_availability_settings_classification_rules_match";
  DROP TYPE "public"."enum_availability_settings_classification_rules_field";
  DROP TYPE "public"."enum_availability_settings_report_sheet_active_style";
  DROP TYPE "public"."enum_availability_settings_report_heat_ended_style";`)
}
