import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Bereiche (Issue #328). Neue Sammlung `areas` (Kennung, Name, Dienstgruppen in `areas_rels`) mit der festen Zeile „Gesamt“ (`all`).
// Die Zuweisungen am Benutzer (`users_assignments`) tragen statt „alle Gruppen“ und Gruppenliste jetzt Bereiche
// (`users_rels`, Pfad `assignments.<Zeile>.areas`):
//   - Haken „alle Dienstgruppen“ (`all_groups`) wird der Bereich `all`.
//   - Jede verschiedene Gruppenliste wird ein Bereich `bereich-<n>`, gleiche Listen teilen sich einen. Der Name nennt die Gruppen,
//     der Admin benennt ihn danach um.
//   - Ohne Haken und ohne Gruppe bleibt die Zuweisung ohne Bereich (kein Zugriff, wie bisher).
// Die alten Strukturen (`users_assignments.all_groups`, die Verweise `assignments.<Zeile>.groups` in `users_rels`) bleiben
// unverändert stehen, damit ein Zurückrollen auf das vorige Image nichts verliert. Ein Folge-Issue (#324) entfernt sie.
// Zurückrollen: erst `payload migrate:down`, dann das alte Image starten. `down` rechnet aus den Bereichen zurück, denn Payload
// löscht die liegen gebliebenen Gruppenverweise beim nächsten Speichern eines Benutzers.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "areas" (
   	"id" varchar PRIMARY KEY NOT NULL,
   	"name" varchar NOT NULL,
   	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
   	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
   );
   CREATE TABLE "areas_rels" (
   	"id" serial PRIMARY KEY NOT NULL,
   	"order" integer,
   	"parent_id" varchar NOT NULL,
   	"path" varchar NOT NULL,
   	"service_groups_id" integer
   );
   ALTER TABLE "areas_rels" ADD CONSTRAINT "areas_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."areas"("id") ON DELETE cascade ON UPDATE no action;
   ALTER TABLE "areas_rels" ADD CONSTRAINT "areas_rels_service_groups_fk" FOREIGN KEY ("service_groups_id") REFERENCES "public"."service_groups"("id") ON DELETE cascade ON UPDATE no action;
   CREATE INDEX "areas_updated_at_idx" ON "areas" USING btree ("updated_at");
   CREATE INDEX "areas_created_at_idx" ON "areas" USING btree ("created_at");
   CREATE INDEX "areas_rels_order_idx" ON "areas_rels" USING btree ("order");
   CREATE INDEX "areas_rels_parent_idx" ON "areas_rels" USING btree ("parent_id");
   CREATE INDEX "areas_rels_path_idx" ON "areas_rels" USING btree ("path");
   CREATE INDEX "areas_rels_service_groups_id_idx" ON "areas_rels" USING btree ("service_groups_id");

   ALTER TABLE "users_rels" ADD COLUMN "areas_id" varchar;
   ALTER TABLE "users_rels" ADD CONSTRAINT "users_rels_areas_fk" FOREIGN KEY ("areas_id") REFERENCES "public"."areas"("id") ON DELETE cascade ON UPDATE no action;
   CREATE INDEX "users_rels_areas_id_idx" ON "users_rels" USING btree ("areas_id");
   ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "areas_id" varchar;
   ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_areas_fk" FOREIGN KEY ("areas_id") REFERENCES "public"."areas"("id") ON DELETE cascade ON UPDATE no action;
   CREATE INDEX "payload_locked_documents_rels_areas_id_idx" ON "payload_locked_documents_rels" USING btree ("areas_id");

   INSERT INTO "areas" ("id", "name") VALUES ('all', 'Gesamt');

   -- Haken „alle Dienstgruppen“ wird der Bereich „Gesamt“
   INSERT INTO "users_rels" ("order", "parent_id", "path", "areas_id")
     SELECT 1, a."_parent_id", 'assignments.' || (a."_order" - 1) || '.areas', 'all'
     FROM "users_assignments" a WHERE COALESCE(a."all_groups", false);

   -- Jede Zuweisung ohne Haken und ihre Gruppenliste (Schlüssel = sortierte Kennungen, NULL ohne Gruppe)
   CREATE TEMP TABLE "tmp_sets" ON COMMIT DROP AS
     SELECT a."_parent_id" AS "user_id", a."_order" AS "ord",
            (SELECT string_agg(DISTINCT r."service_groups_id"::text, ',' ORDER BY r."service_groups_id"::text)
               FROM "users_rels" r
              WHERE r."parent_id" = a."_parent_id" AND r."path" = 'assignments.' || (a."_order" - 1) || '.groups'
                AND r."service_groups_id" IS NOT NULL) AS "key"
     FROM "users_assignments" a WHERE NOT COALESCE(a."all_groups", false);
   -- Die Zahl der Kennungen im Schlüssel sortiert als Text: für den Vergleich gleicher Listen genügt es
   CREATE TEMP TABLE "tmp_areas" ON COMMIT DROP AS
     SELECT k."key", 'bereich-' || (row_number() OVER (ORDER BY k."key"))::text AS "id"
     FROM (SELECT DISTINCT "key" FROM "tmp_sets" WHERE "key" IS NOT NULL) k;
   INSERT INTO "areas" ("id", "name")
     SELECT t."id", left('Bereich: ' || (
         SELECT string_agg(g."name", ', ' ORDER BY g."name") FROM "service_groups" g
          WHERE g."id"::text = ANY (string_to_array(t."key", ','))), 100)
     FROM "tmp_areas" t;
   INSERT INTO "areas_rels" ("order", "parent_id", "path", "service_groups_id")
     SELECT u."n"::int, t."id", 'groups', u."gid"::int
     FROM "tmp_areas" t, unnest(string_to_array(t."key", ',')) WITH ORDINALITY AS u("gid", "n");
   INSERT INTO "users_rels" ("order", "parent_id", "path", "areas_id")
     SELECT 1, s."user_id", 'assignments.' || (s."ord" - 1) || '.areas', t."id"
     FROM "tmp_sets" s JOIN "tmp_areas" t ON t."key" = s."key";`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // Rückweg: „Gesamt“ wird wieder der Haken, die Bereiche werden wieder Gruppenverweise. Eigene Namen der Bereiche entfallen.
  await db.execute(sql`
   UPDATE "users_assignments" a SET "all_groups" = EXISTS (
     SELECT 1 FROM "users_rels" r
      WHERE r."parent_id" = a."_parent_id" AND r."path" = 'assignments.' || (a."_order" - 1) || '.areas' AND r."areas_id" = 'all');
   DELETE FROM "users_rels" WHERE "path" LIKE 'assignments.%.groups';
   INSERT INTO "users_rels" ("order", "parent_id", "path", "service_groups_id")
     SELECT (row_number() OVER (PARTITION BY x."user_id", x."ord" ORDER BY x."gid"))::int, x."user_id", 'assignments.' || (x."ord" - 1) || '.groups', x."gid"
     FROM (
       SELECT DISTINCT a."_parent_id" AS "user_id", a."_order" AS "ord", ar."service_groups_id" AS "gid"
       FROM "users_assignments" a
       JOIN "users_rels" ur ON ur."parent_id" = a."_parent_id" AND ur."path" = 'assignments.' || (a."_order" - 1) || '.areas'
         AND ur."areas_id" IS NOT NULL AND ur."areas_id" <> 'all'
       JOIN "areas_rels" ar ON ar."parent_id" = ur."areas_id" AND ar."path" = 'groups' AND ar."service_groups_id" IS NOT NULL
       WHERE NOT COALESCE(a."all_groups", false)
     ) x;
   DELETE FROM "users_rels" WHERE "path" LIKE 'assignments.%.areas';
   ALTER TABLE "users_rels" DROP COLUMN "areas_id";
   ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "areas_id";
   DROP TABLE "areas_rels" CASCADE;
   DROP TABLE "areas" CASCADE;`)
}
