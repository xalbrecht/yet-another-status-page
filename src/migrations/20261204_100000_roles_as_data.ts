import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Rollen als Daten (Issue #323). Neue Sammlung `roles` mit den drei Grundrollen, `users.roles` wird ein Verweis darauf
// (Kennung = Id, die Werte bleiben `admin`, `servicedesk`, `produktmanager`), die vier festen Gruppenfelder der Benutzer
// werden das Feld „Zuweisungen“ (`users_assignments`). Die alten Strukturen (`users_roles`, die vier Spalten, ihre
// Verweise in `users_rels`) bleiben unverändert stehen, damit ein Zurückrollen auf das vorige Image nichts verliert.
// Ein Folge-Issue entfernt sie.
// Zurückrollen: erst `payload migrate:down`, dann das alte Image starten. Nur das Image zu tauschen belebt den Stand vor dieser
// Migration (`users_roles`, vier Spalten) wieder: Rollen, die danach entzogen wurden, wären zurück.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "roles" (
   	"id" varchar PRIMARY KEY NOT NULL,
   	"name" varchar NOT NULL,
   	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
   	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
   );
   CREATE TABLE "roles_texts" (
   	"id" serial PRIMARY KEY NOT NULL,
   	"order" integer NOT NULL,
   	"parent_id" varchar NOT NULL,
   	"path" varchar NOT NULL,
   	"text" varchar
   );
   ALTER TABLE "roles_texts" ADD CONSTRAINT "roles_texts_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;
   CREATE INDEX "roles_updated_at_idx" ON "roles" USING btree ("updated_at");
   CREATE INDEX "roles_created_at_idx" ON "roles" USING btree ("created_at");
   CREATE INDEX "roles_texts_order_parent" ON "roles_texts" USING btree ("order", "parent_id");

   INSERT INTO "roles" ("id", "name") VALUES ('admin', 'Admin'), ('servicedesk', 'Service desk'), ('produktmanager', 'Product manager');
   INSERT INTO "roles_texts" ("order", "parent_id", "path", "text") VALUES
     (1, 'servicedesk', 'rights', 'incidents.read'),
     (2, 'servicedesk', 'rights', 'incidents.write'),
     (3, 'servicedesk', 'rights', 'maintenances.read'),
     (4, 'servicedesk', 'rights', 'maintenances.write'),
     (5, 'servicedesk', 'rights', 'templates.manage'),
     (6, 'servicedesk', 'rights', 'notifications.manage'),
     (7, 'servicedesk', 'rights', 'services.read'),
     (8, 'servicedesk', 'rights', 'media.manage'),
     (1, 'produktmanager', 'rights', 'incidents.read'),
     (2, 'produktmanager', 'rights', 'maintenances.read'),
     (3, 'produktmanager', 'rights', 'maintenances.write'),
     (4, 'produktmanager', 'rights', 'report.view'),
     (5, 'produktmanager', 'rights', 'report.send'),
     (6, 'produktmanager', 'rights', 'statuslog.read'),
     (7, 'produktmanager', 'rights', 'services.read');

   ALTER TABLE "users_rels" ADD COLUMN "roles_id" varchar;
   ALTER TABLE "users_rels" ADD CONSTRAINT "users_rels_roles_fk" FOREIGN KEY ("roles_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;
   CREATE INDEX "users_rels_roles_id_idx" ON "users_rels" USING btree ("roles_id");
   ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "roles_id" varchar;
   ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_roles_fk" FOREIGN KEY ("roles_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;
   CREATE INDEX "payload_locked_documents_rels_roles_id_idx" ON "payload_locked_documents_rels" USING btree ("roles_id");

   CREATE TABLE "users_assignments" (
   	"_order" integer NOT NULL,
   	"_parent_id" integer NOT NULL,
   	"id" varchar PRIMARY KEY NOT NULL,
   	"role_id" varchar NOT NULL,
   	"all_groups" boolean DEFAULT false
   );
   ALTER TABLE "users_assignments" ADD CONSTRAINT "users_assignments_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE set null ON UPDATE no action;
   ALTER TABLE "users_assignments" ADD CONSTRAINT "users_assignments_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
   CREATE INDEX "users_assignments_order_idx" ON "users_assignments" USING btree ("_order");
   CREATE INDEX "users_assignments_parent_id_idx" ON "users_assignments" USING btree ("_parent_id");
   CREATE INDEX "users_assignments_role_idx" ON "users_assignments" USING btree ("role_id");

   -- Rollen der Benutzer als Verweise
   INSERT INTO "users_rels" ("order", "parent_id", "path", "roles_id")
     SELECT "order", "parent_id", 'roles', "value"::text FROM "users_roles";

   -- Zuweisungen: je Benutzer und besessener Rolle ServiceDesk bzw. Produktmanager eine Zeile
   CREATE TEMP TABLE "tmp_assignments" ON COMMIT DROP AS
     SELECT u."id" AS "user_id", r."role", r."all_groups",
            (row_number() OVER (PARTITION BY u."id" ORDER BY r."role") - 1)::int AS "idx"
     FROM "users" u
     JOIN LATERAL (
       SELECT 'servicedesk' AS "role", COALESCE(u."servicedesk_alle_gruppen", false) AS "all_groups"
         WHERE EXISTS (SELECT 1 FROM "users_roles" ur WHERE ur."parent_id" = u."id" AND ur."value"::text = 'servicedesk')
       UNION ALL
       SELECT 'produktmanager', COALESCE(u."produktmanager_alle_gruppen", false)
         WHERE EXISTS (SELECT 1 FROM "users_roles" ur WHERE ur."parent_id" = u."id" AND ur."value"::text = 'produktmanager')
     ) r ON true;
   INSERT INTO "users_assignments" ("_order", "_parent_id", "id", "role_id", "all_groups")
     SELECT "idx" + 1, "user_id", substr(md5(random()::text || clock_timestamp()::text || "user_id"::text || "role"), 1, 24), "role", "all_groups"
     FROM "tmp_assignments";
   INSERT INTO "users_rels" ("order", "parent_id", "path", "service_groups_id")
     SELECT old."order", t."user_id", 'assignments.' || t."idx" || '.groups', old."service_groups_id"
     FROM "tmp_assignments" t
     JOIN "users_rels" old ON old."parent_id" = t."user_id"
       AND old."path" = CASE t."role" WHEN 'servicedesk' THEN 'servicedeskGruppen' ELSE 'produktmanagerGruppen' END
     WHERE old."service_groups_id" IS NOT NULL;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // Rückweg: Rollen und Zuweisungen zurück in die alten Strukturen kopieren. Eigene Rollen kennt der alte Stand nicht, sie entfallen.
  await db.execute(sql`
   DELETE FROM "users_roles";
   INSERT INTO "users_roles" ("order", "parent_id", "value")
     SELECT "order", "parent_id", "roles_id"::"enum_users_roles"
     FROM "users_rels" WHERE "path" = 'roles' AND "roles_id" IN ('admin', 'servicedesk', 'produktmanager');
   UPDATE "users" u SET
     "servicedesk_alle_gruppen" = COALESCE((SELECT bool_or(a."all_groups") FROM "users_assignments" a WHERE a."_parent_id" = u."id" AND a."role_id" = 'servicedesk'), false),
     "produktmanager_alle_gruppen" = COALESCE((SELECT bool_or(a."all_groups") FROM "users_assignments" a WHERE a."_parent_id" = u."id" AND a."role_id" = 'produktmanager'), false);
   DELETE FROM "users_rels" WHERE "path" IN ('servicedeskGruppen', 'produktmanagerGruppen');
   INSERT INTO "users_rels" ("order", "parent_id", "path", "service_groups_id")
     SELECT r."order", a."_parent_id", CASE a."role_id" WHEN 'servicedesk' THEN 'servicedeskGruppen' ELSE 'produktmanagerGruppen' END, r."service_groups_id"
     FROM "users_assignments" a
     JOIN "users_rels" r ON r."parent_id" = a."_parent_id" AND r."path" = 'assignments.' || (a."_order" - 1) || '.groups'
     WHERE a."role_id" IN ('servicedesk', 'produktmanager') AND r."service_groups_id" IS NOT NULL;
   DELETE FROM "users_rels" WHERE "path" = 'roles' OR "path" LIKE 'assignments.%';
   ALTER TABLE "users_rels" DROP COLUMN "roles_id";
   ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "roles_id";
   DROP TABLE "users_assignments" CASCADE;
   DROP TABLE "roles_texts" CASCADE;
   DROP TABLE "roles" CASCADE;`)
}
