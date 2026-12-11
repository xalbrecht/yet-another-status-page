import { test } from 'node:test'
import assert from 'node:assert/strict'
import pg from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { up, down } from '@/migrations/20261209_300000_drop_old_user_role_fields'
import { dropTestDatabase } from './drop-test-database'

/**
 * Die Migration gegen eine echte PostgreSQL (Issue #324). Läuft nur mit gesetztem `TEST_DATABASE_URL`, sonst übersprungen.
 * Die Migration nennt das Schema `public` ausdrücklich, deshalb legt der Test eine eigene Datenbank an und entfernt sie am Ende.
 * Ausgangslage ist der Stand nach #323 und #328: neue Strukturen (Rollen als Verweis, Zuweisungen mit Bereichen) und die alten daneben.
 */
const url = process.env.TEST_DATABASE_URL

const SETUP = `
  create type enum_users_roles as enum ('admin', 'servicedesk', 'produktmanager');
  create table users (id serial primary key, servicedesk_alle_gruppen boolean default false, produktmanager_alle_gruppen boolean default false);
  create table service_groups (id serial primary key);
  create table roles (id varchar primary key);
  create table areas (id varchar primary key);
  create table areas_rels (id serial primary key, "order" integer, parent_id varchar not null, path varchar not null, service_groups_id integer);
  create table users_roles ("order" integer not null, parent_id integer not null, value enum_users_roles, id serial primary key);
  create table users_assignments (_order integer not null, _parent_id integer not null, id varchar primary key, role_id varchar not null, all_groups boolean default false);
  create table users_rels (id serial primary key, "order" integer, parent_id integer not null, path varchar not null, roles_id varchar, areas_id varchar, service_groups_id integer);
  alter table users_rels add constraint users_rels_service_groups_fk foreign key (service_groups_id) references service_groups(id) on delete cascade;
  create index users_rels_service_groups_id_idx on users_rels (service_groups_id);
  insert into roles values ('admin'), ('servicedesk'), ('produktmanager');
  insert into areas values ('all'), ('nord');
  insert into service_groups values (1), (2);
  insert into areas_rels ("order", parent_id, path, service_groups_id) values (1, 'nord', 'groups', 1), (2, 'nord', 'groups', 2);
  -- Benutzer 1: Admin. Benutzer 2: ServiceDesk, Bereich Gesamt. Benutzer 3: Produktmanager, Bereich nord (Gruppen 1 und 2).
  insert into users (id, servicedesk_alle_gruppen, produktmanager_alle_gruppen) values (1, false, false), (2, true, false), (3, false, false);
  insert into users_roles ("order", parent_id, value) values (1, 1, 'admin'), (1, 2, 'servicedesk'), (1, 3, 'produktmanager');
  insert into users_assignments (_order, _parent_id, id, role_id, all_groups) values (1, 2, 'a2', 'servicedesk', true), (1, 3, 'a3', 'produktmanager', false);
  insert into users_rels ("order", parent_id, path, roles_id) values (1, 1, 'roles', 'admin'), (1, 2, 'roles', 'servicedesk'), (1, 3, 'roles', 'produktmanager');
  insert into users_rels ("order", parent_id, path, areas_id) values (1, 2, 'assignments.0.areas', 'all'), (1, 3, 'assignments.0.areas', 'nord');
  insert into users_rels ("order", parent_id, path, service_groups_id) values
    (1, 3, 'produktmanagerGruppen', 1), (2, 3, 'produktmanagerGruppen', 2), (1, 3, 'assignments.0.groups', 1), (2, 3, 'assignments.0.groups', 2);`

test('Migration: up entfernt die alten Strukturen, down stellt sie samt Werten wieder her', { skip: !url, timeout: 60_000 }, async () => {
  const admin = new pg.Client({ connectionString: url })
  await admin.connect()
  const name = `drop_old_user_${Date.now()}`
  await admin.query(`create database ${name}`)
  const target = new URL(url!)
  target.pathname = `/${name}`
  const pool = new pg.Pool({ connectionString: target.toString(), max: 1 })
  const migrate = (fn: typeof up) => fn({ db: drizzle(pool) } as unknown as Parameters<typeof up>[0])
  const rows = async (sql: string) => (await pool.query(sql)).rows
  try {
    await pool.query(SETUP)

    await migrate(up)
    assert.deepEqual(await rows(`select table_name from information_schema.tables where table_schema = 'public' and table_name = 'users_roles'`), [])
    assert.deepEqual(await rows(`select 1 from pg_type where typname = 'enum_users_roles'`), [])
    const columns = (await rows(`select table_name || '.' || column_name as c from information_schema.columns where table_schema = 'public'`)).map((r) => r.c)
    for (const gone of ['users.servicedesk_alle_gruppen', 'users.produktmanager_alle_gruppen', 'users_assignments.all_groups', 'users_rels.service_groups_id']) {
      assert.ok(!columns.includes(gone), `${gone} bleibt stehen`)
    }
    // Die neuen Strukturen bleiben unberührt
    assert.deepEqual(
      (await rows(`select path from users_rels order by id`)).map((r) => r.path),
      ['roles', 'roles', 'roles', 'assignments.0.areas', 'assignments.0.areas'],
    )
    assert.equal((await rows(`select count(*)::int as n from users_assignments`))[0].n, 2)

    await migrate(down)
    assert.deepEqual((await rows(`select parent_id, value::text as value from users_roles order by parent_id`)), [
      { parent_id: 1, value: 'admin' },
      { parent_id: 2, value: 'servicedesk' },
      { parent_id: 3, value: 'produktmanager' },
    ])
    assert.deepEqual(await rows(`select id, servicedesk_alle_gruppen as sd, produktmanager_alle_gruppen as pm from users order by id`), [
      { id: 1, sd: false, pm: false },
      { id: 2, sd: true, pm: false },
      { id: 3, sd: false, pm: false },
    ])
    assert.deepEqual(await rows(`select id, all_groups from users_assignments order by id`), [
      { id: 'a2', all_groups: true },
      { id: 'a3', all_groups: false },
    ])
    assert.deepEqual(await rows(`select parent_id, path, service_groups_id from users_rels where service_groups_id is not null order by path, service_groups_id`), [
      { parent_id: 3, path: 'assignments.0.groups', service_groups_id: 1 },
      { parent_id: 3, path: 'assignments.0.groups', service_groups_id: 2 },
      { parent_id: 3, path: 'produktmanagerGruppen', service_groups_id: 1 },
      { parent_id: 3, path: 'produktmanagerGruppen', service_groups_id: 2 },
    ])
    assert.equal((await rows(`select count(*)::int as n from pg_constraint where conname = 'users_rels_service_groups_fk'`))[0].n, 1)

    // Nach dem Rückweg lässt sich die Migration wieder ausführen
    await migrate(up)
    assert.deepEqual(await rows(`select 1 from pg_type where typname = 'enum_users_roles'`), [])
  } finally {
    await pool.end()
    await dropTestDatabase(admin, name)
    await admin.end()
  }
})
