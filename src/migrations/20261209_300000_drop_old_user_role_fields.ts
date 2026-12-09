import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Alte Rollen- und Gruppenfelder der Benutzer entfernen (Issue #324, Folge von #323 und #328).
// Entfällt:
//   - aus #323: Tabelle `users_roles`, Enum `enum_users_roles`, die Spalten `users.servicedesk_alle_gruppen` und
//     `users.produktmanager_alle_gruppen`, die Zeilen `servicedeskGruppen` und `produktmanagerGruppen` in `users_rels`;
//   - aus #328: die Spalte `users_assignments.all_groups`, die Zeilen `assignments.<Zeile>.groups` in `users_rels` und
//     damit die Spalte `users_rels.service_groups_id` samt Constraint und Index (kein Feld nutzt sie mehr).
// Voraussetzung: Das Image mit #323 und #328 läuft überall, ein Zurückrollen auf ein älteres Image ist nicht mehr vorgesehen.
// `down` legt die Strukturen an und rechnet die Werte aus den Rollen und den Bereichen zurück (wie die `down` von #323 und #328).
// Eigene Rollen und eigene Namen der Bereiche kennen die alten Strukturen nicht, sie entfallen dort.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   DELETE FROM "users_rels" WHERE "path" IN ('servicedeskGruppen', 'produktmanagerGruppen') OR "path" LIKE 'assignments.%.groups';
   ALTER TABLE "users_rels" DROP COLUMN "service_groups_id";
   ALTER TABLE "users_assignments" DROP COLUMN "all_groups";
   ALTER TABLE "users" DROP COLUMN "servicedesk_alle_gruppen";
   ALTER TABLE "users" DROP COLUMN "produktmanager_alle_gruppen";
   DROP TABLE "users_roles" CASCADE;
   DROP TYPE "public"."enum_users_roles";`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_users_roles" AS ENUM('admin', 'servicedesk', 'produktmanager');
   CREATE TABLE "users_roles" (
   	"order" integer NOT NULL,
   	"parent_id" integer NOT NULL,
   	"value" "enum_users_roles",
   	"id" serial PRIMARY KEY NOT NULL
   );
   ALTER TABLE "users_roles" ADD CONSTRAINT "users_roles_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
   CREATE INDEX "users_roles_order_idx" ON "users_roles" USING btree ("order");
   CREATE INDEX "users_roles_parent_idx" ON "users_roles" USING btree ("parent_id");
   ALTER TABLE "users" ADD COLUMN "servicedesk_alle_gruppen" boolean DEFAULT false;
   ALTER TABLE "users" ADD COLUMN "produktmanager_alle_gruppen" boolean DEFAULT false;
   ALTER TABLE "users_assignments" ADD COLUMN "all_groups" boolean DEFAULT false;
   ALTER TABLE "users_rels" ADD COLUMN "service_groups_id" integer;
   ALTER TABLE "users_rels" ADD CONSTRAINT "users_rels_service_groups_fk" FOREIGN KEY ("service_groups_id") REFERENCES "public"."service_groups"("id") ON DELETE cascade ON UPDATE no action;
   CREATE INDEX "users_rels_service_groups_id_idx" ON "users_rels" USING btree ("service_groups_id");

   -- Rollen: die drei Grundrollen zurück in die Liste
   INSERT INTO "users_roles" ("order", "parent_id", "value")
     SELECT "order", "parent_id", "roles_id"::"enum_users_roles"
     FROM "users_rels" WHERE "path" = 'roles' AND "roles_id" IN ('admin', 'servicedesk', 'produktmanager');

   -- Haken „alle Dienstgruppen“: der Bereich „Gesamt“ (all) in der Zuweisung
   UPDATE "users_assignments" a SET "all_groups" = EXISTS (
     SELECT 1 FROM "users_rels" r
      WHERE r."parent_id" = a."_parent_id" AND r."path" = 'assignments.' || (a."_order" - 1) || '.areas' AND r."areas_id" = 'all');
   UPDATE "users" u SET
     "servicedesk_alle_gruppen" = COALESCE((SELECT bool_or(a."all_groups") FROM "users_assignments" a WHERE a."_parent_id" = u."id" AND a."role_id" = 'servicedesk'), false),
     "produktmanager_alle_gruppen" = COALESCE((SELECT bool_or(a."all_groups") FROM "users_assignments" a WHERE a."_parent_id" = u."id" AND a."role_id" = 'produktmanager'), false);

   -- Gruppenverweise: die Dienstgruppen der Bereiche (ohne „Gesamt“), je Zuweisung und je alte Rolle
   CREATE TEMP TABLE "tmp_groups" ON COMMIT DROP AS
     SELECT DISTINCT a."_parent_id" AS "user_id", a."_order" AS "ord", a."role_id", ar."service_groups_id" AS "gid"
     FROM "users_assignments" a
     JOIN "users_rels" ur ON ur."parent_id" = a."_parent_id" AND ur."path" = 'assignments.' || (a."_order" - 1) || '.areas'
       AND ur."areas_id" IS NOT NULL AND ur."areas_id" <> 'all'
     JOIN "areas_rels" ar ON ar."parent_id" = ur."areas_id" AND ar."path" = 'groups' AND ar."service_groups_id" IS NOT NULL
     WHERE NOT COALESCE(a."all_groups", false);
   INSERT INTO "users_rels" ("order", "parent_id", "path", "service_groups_id")
     SELECT (row_number() OVER (PARTITION BY "user_id", "ord" ORDER BY "gid"))::int, "user_id", 'assignments.' || ("ord" - 1) || '.groups', "gid"
     FROM "tmp_groups";
   INSERT INTO "users_rels" ("order", "parent_id", "path", "service_groups_id")
     SELECT (row_number() OVER (PARTITION BY "user_id", "role_id" ORDER BY "gid"))::int, "user_id",
            CASE "role_id" WHEN 'servicedesk' THEN 'servicedeskGruppen' ELSE 'produktmanagerGruppen' END, "gid"
     FROM "tmp_groups" WHERE "role_id" IN ('servicedesk', 'produktmanager');`)
}
