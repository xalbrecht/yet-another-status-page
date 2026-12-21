# Testing

This page describes how the tests of this fork are run, what they cover and which pitfalls have cost time. The basic setup (Docker environment, Playwright, helpers) is in [`tests/README.md`](https://github.com/xalbrecht/yet-another-status-page/blob/main/tests/README.md).

## What exists

- **End-to-end tests** (Playwright, project `chromium`, folder `tests/e2e/`).
- **Unit tests for pure calculation code** (`npm run test:unit`, folder `tests/unit/`, `tsx --test`). They need neither a browser nor a running server. The script loads `tests/unit/setup-language.ts` first, which sets `DEFAULT_LANGUAGE=de` unless the variable is already set: many of these tests expect German texts. They cover the availability rules in `src/lib/availability.ts`.
- **Unit test against a real PostgreSQL** (`tests/unit/report-send-lock-postgres.test.ts`). It checks the lock that allows only one report dispatch at a time (two connection pools exclude each other, a dropped connection frees the lock). It is skipped unless `TEST_DATABASE_URL` is set. Run it against a throwaway database:

  ```bash
  docker run -d --rm --name lock-test -e POSTGRES_PASSWORD=x -p 55432:5432 postgres:16-alpine
  TEST_DATABASE_URL=postgres://postgres:x@localhost:55432/postgres npx tsx --test tests/unit/report-send-lock-postgres.test.ts
  docker rm -f lock-test
  ```

  Wait until `docker exec lock-test pg_isready -U postgres` succeeds before the second command. The CI job `checks` runs it: it starts a PostgreSQL service and sets `TEST_DATABASE_URL`.
- **Migration check** (`npm run check:migrations`, script `scripts/check-migrations.mts`). The E2E tests run in development mode, where Payload creates the schema from the configuration and the migrations do not run. In production only the migrations apply, so a column missing from a migration shows up only in the container. The check creates two empty databases, runs all migrations in the first (`payload migrate`), lets development mode create the schema in the second, and compares tables, columns, indexes, constraints and enums. It exits with 1 on any difference that is not on the short `ALLOWED` list in the script. It needs a PostgreSQL server whose user may create databases (`CHECK_MIGRATIONS_DATABASE_URL`, default `postgres://postgres:test@localhost:5432/postgres`) and takes about 20 seconds. The CI job `checks` runs it:

  ```bash
  docker run -d --rm --name migration-check -e POSTGRES_PASSWORD=test -p 5432:5432 postgres:16-alpine
  npm run check:migrations
  docker rm -f migration-check
  ```
- **Test tags** (`tests/e2e/`). Every E2E test carries exactly one *level* tag and at least one *area* tag, set on the `test.describe` block: `test.describe('…', { tag: ['@admin', '@wartungen'] }, () => { … })`.
  - Level: `@admin` (functions of the admin area; the tests call their routes and data over HTTP, none of them operates the admin panel in the browser), `@public` (public pages in the browser), `@api` (public REST interfaces and feeds).
  - Area: `@statusseite`, `@hilfe`, `@laufband`, `@lagebild`, `@stoerungen`, `@wartungen`, `@vorlagen`, `@dienste`, `@bericht`, `@statusprotokoll`, `@abonnenten`, `@schnittstelle`, `@system`. A test may carry several.
  - Run a selection: `npx playwright test --project=chromium --grep @wartungen`. `--grep` takes a regular expression. Either tag: `--grep "@lagebild|@bericht"`. Both tags on the same test: `--grep "(?=.*@public)(?=.*@wartungen)"`. Everything except one tag: `--grep-invert @public`.
  - `tests/test-selection.json` maps source paths to tags (first matching entry wins, `*` means the full suite). `npm run check:test-selection` fails for a test without level or area, for a file under `src/` without an entry, and for an outdated entry. It only lists tests, it runs nothing. The CI job `checks` runs it. A new file under `src/` needs an entry in the table, a new test needs tags.
- The tests run against **`next dev`**, not against the production image. Locally `scripts/run-e2e-tests.sh` starts it in a Docker container (`docker-compose.test.yml`). In CI the job `e2e-tests` runs `npm run dev` directly on the runner with PostgreSQL as a service container, because a second `npm install` in a container cost about 55 seconds per run. Both use the same environment variables. Behavior that differs in the production build (compile times, memory) is not covered.
- **Test selection per pull request** (`npm run select:e2e`, script `scripts/select-e2e.mts`, rules in `decideSelection` in `scripts/test-selection.ts`). The job `e2e-tests` reads the files a pull request changes (`git diff origin/main...HEAD`), looks up their tags in `tests/test-selection.json` and runs only the test files that contain a test with one of these tags, plus every changed test file. A selected file runs completely. A selection runs in both shards of the job, like the full suite (`--shard`, with `--pass-with-no-tests`, because a very small selection can leave one shard empty). The paths of the help (`src/lib/help/**`, `src/components/help/**`, `src/components/admin/help/**`, `src/app/(frontend)/help/**`, `src/app/api/help/**`) and the default help texts (`help/**`) select only the tests tagged `@hilfe`. The summary of the run names the selection and the reason. The full suite runs for: a push to `main`, the label `e2e:alles` on the pull request, a changed path with `*` or without an entry in the table, and changes to `package.json`, `package-lock.json`, `playwright.config.*`, `tests/utils/**`, `tests/seed/**`, `tests/e2e/global-setup.ts`, `next.config.*`, `tsconfig.json`, `postcss.config.*`, `globals.d.ts`, `public/**`, Docker files, `.github/workflows/**` and the selection itself (`tests/test-selection.json`, `scripts/select-e2e.mts`, `scripts/test-selection.ts`, `scripts/e2e-list.mts`). Any trigger other than a pull request also runs everything. It also runs when tags are selected but no test carries them. If nothing a test covers has changed (for example only `scripts/`), the job stays green and skips start, seed and tests. Every label change on a pull request starts a new run and cancels the older one, so `e2e:alles` takes effect at once. Preview locally: `npm run select:e2e` (compares with `origin/main`).
- **Access protection** (second CI run). The test server runs with `PAYLOAD_PUBLIC_ALLOW_WRITES=true` so the tests can create data without logging in, which leaves the admin routes open. The tests "anonyme Anfrage wird mit Status 401 abgewiesen" (report, export, mail dispatch, the two status-log routes) skip themselves there unless `E2E_ACCESS_LOCKED=1` is set. This run happens only with the full suite or when a selected test is tagged `@api` or `@admin`. After the main run the job `e2e-tests` stops the server, starts it again with `PAYLOAD_PUBLIC_ALLOW_WRITES=false` and runs only these tests (`--grep "anonyme Anfrage wird mit Status 401"`). A new route that requires a login needs such a test with the same title.
- Most tests create their own data through the Payload REST API (`tests/utils/payload-helpers.ts`) and use unique names (`Date.now()`), so they do not depend on the seed data.

### Situation overview (`tests/e2e/lagebild.spec.ts`)

The file runs in `serial` mode, because the tests change the **global settings** (`lagebildVariant`, `lagebildPeriodDays`, `lagebildBarHours`). `afterAll` resets them.

| Test | Covers |
|---|---|
| hidden by default | Situation overview is off in the default settings |
| status change shows as tile, bar and entry | Tile, bar and list entry for variants A and B |
| click on a tile opens the services | `aria-expanded`, panel, 144 strokes per bar, tooltip with time and status, availability, close on second click |
| look-back | Admin default, visitor choice (`?rueckschau=`), invalid value |
| bar period | Admin default 12 or 24 hours, visitor choice (`?balken=`), header text, 144 strokes, invalid value |
| filter per group | Group filter, address (`?gruppe=`) |
| incident sets service status | Incident impact sets the status and resolving resets it |
| worst open status wins | Two open incidents on one service |

### Availability target and reconstruction

- `tests/e2e/availability-target.spec.ts` (serial, resets the setting): default 99, saving 99.5, value above 100 rejected.
- `tests/unit/availability.test.ts`: availability rules and target resolution (service, group, global).
- `tests/unit/incident-classification.test.ts` and `tests/unit/status-reconstruction.test.ts`: classification of incidents and the reconstructed status log.
- The E2E environment creates the schema by schema push, so the SQL of the migrations `20261112_100000` and `20261112_100100` does not run there. Run them against a copy of a database with real incidents (`npx payload migrate` with `DATABASE_URI` pointing to the copy) and check the counts the second migration logs.

### Status log maintenance

- `tests/e2e/status-log-rebuild.spec.ts` (serial): the preview writes nothing, running replaces only reconstructed entries and keeps the operation entries, a second run changes nothing.
- `tests/e2e/maintenance-conversion.spec.ts` (serial): preview, conversion of a resolved maintenance incident (completed maintenance, incident deleted, no notification draft), second run finds nothing, open incidents and incidents classified by hand stay.
- `tests/unit/maintenance-conversion.test.ts`, `tests/unit/status-log-view.test.tsx` and the additions to `tests/unit/incident-classification.test.ts`: planning of the conversion, display of the admin page, classification by hand.
- The admin page itself is not covered by an automatic browser test. Check it by hand: create a user (`POST /api/users/first-register` on a fresh test environment), log in, open `/admin/protokoll-pflege`, run both previews.

### Availability report

- `tests/unit/report-period.test.ts`, `report-maintenance-time.test.ts`, `report-metrics.test.ts`, `report-params.test.ts`, `report-aggregate.test.ts`: periods in the time zone of the settings (including the daylight saving change), maintenance time, the three maintenance types with the example from the concept, selection from the address and the aggregation (group value, months with target met, weakest services).
- `tests/unit/report-view.test.tsx`: display of the page and of the selection fields as text.
- `tests/unit/report-export-*.test.ts(x)`, `report-group-sheet*.test.ts(x)`, `report-heat.test.ts`: the export (SVG of the blocks and rendering to PNG, Excel read back with `exceljs`, PDF page counts, file list and folder names, buttons) and the group sheet. Shared test data is in `tests/unit/export-fixtures.ts`. Text in the images is not checked: the font comes from the image, see "Export" in the availability report manual.
- `tests/e2e/availability-report.spec.ts`: the JSON route `/api/availability-report` (data of a group, invalid input gives status 400, at most 10 weakest services).
- `tests/e2e/availability-report-export.spec.ts`: the export route `/api/availability-report/export` (Excel, PDF, ZIP with all groups and with one group, invalid input gives status 400). Rendering all groups takes a few seconds per group, the file sets a timeout of 240 s.
- `tests/e2e/availability-report-send.spec.ts` (serial, resets the email settings): the dispatch route `/api/availability-report/send` (405 for GET, no recipients, recipients from the address ignored, no SMTP, `resume` and `plan` belong together). The dispatch itself needs a mail server: check it by hand with the catch-all server (`ssh -L 8025:127.0.0.1:8025 <test-host>`, then `http://localhost:8025`). Unit tests: `report-mail.test.ts` (parts, plan id, resume), `report-recipients.test.ts`, `email-attachments.test.ts`, `email-settings-access.test.ts`, `report-send-button.test.tsx`.
- The admin page itself is not covered by an automatic browser test. Check it by hand (see the note under "Status log maintenance"): open `/admin/verfuegbarkeitsbericht`, change every selection, compare a month with known outages.

### Not covered

- Mobile layout and tooltips by touch (checked by hand, see [Browser checklist](./browser-checklist.md)).
- The German interface (the test environment runs in English). Only the specs of this fork that accept both languages would notice a missing German text.
- German time formats (the test environment uses `en-US`, so times show as `08:37 PM` and the "yesterday" prefix is not checked).
- Production build, memory and response time under load (see [Measuring](#measuring-performance-and-memory)).
- Availability values against real data (only against test data).

## Running the tests

### Standard

```bash
npm run test:e2e                       # isolated Docker environment, all tests
npm run test:e2e -- tests/e2e/lagebild.spec.ts   # one file
```

The script starts the app on `http://localhost:3001` and a fresh database, seeds data, runs Playwright and removes the containers.

### Behind a TLS-intercepting proxy

`docker-compose.test.yml` runs `npm install` inside the container. A proxy that replaces TLS certificates makes it fail with `UNABLE_TO_VERIFY_LEAF_SIGNATURE`.

Set `E2E_CA_FILE` to the CA file of the proxy. `scripts/run-e2e-tests.sh` then adds `docker-compose.test-ca.yml`, which mounts the file into the `app` container and sets `NODE_EXTRA_CA_CERTS`:

```bash
E2E_CA_FILE=/path/to/corporate-ca.pem npm run test:e2e
E2E_CA_FILE=/path/to/corporate-ca.pem npm run test:e2e -- tests/e2e/lagebild.spec.ts --workers=1 --timeout=120000
```

Without `E2E_CA_FILE` nothing changes. If the `app` container stops (for example because `npm install` fails), the script ends at once, prints the container logs and, for the certificate error, a hint to set `E2E_CA_FILE`.

To run the steps of the script by hand:

```bash
E2E_CA_FILE=/path/to/corporate-ca.pem docker compose -p yasp-test \
  -f docker-compose.test.yml -f docker-compose.test-ca.yml up -d
# wait until the container is healthy (npm install takes a few minutes the first time)
until [ "$(docker inspect -f '{{.State.Health.Status}}' yasp-test-app-1)" = healthy ]; do sleep 5; done

API_BASE=http://localhost:3001 node tests/seed/seed-test-data.mjs
curl -s -o /dev/null http://localhost:3001/          # warm up, see below

PLAYWRIGHT_BASE_URL=http://localhost:3001 CI= PAYLOAD_PUBLIC_ALLOW_WRITES=true \
  npx playwright test --project=chromium --workers=1 --timeout=120000 tests/e2e/lagebild.spec.ts

docker compose -p yasp-test -f docker-compose.test.yml -f docker-compose.test-ca.yml down -v --remove-orphans
```

`scripts/run-e2e-tests.sh` keeps the volume `test_node_modules` between runs, so `npm install` in the container only updates it. The database lives in memory (`tmpfs`) and is empty at every start. Use `--clean` for a cold start (`down -v` also deletes the volume). With `down` (without `-v`) the volume stays when you work by hand.

The seed script reads `API_BASE`, Playwright reads `PLAYWRIGHT_BASE_URL`. Both default to different ports (`3001` and `3000`), so set them when you run steps by hand.

## Rules when running

- **Use `--workers=1`** for every spec that changes the global settings. Playwright runs files in parallel by default (`fullyParallel`), and two workers overwrite each other's settings.
- **Never use `--repeat-each` with several workers.** The copies run in parallel and create the row of the global `settings` twice (`select count(*) from settings` returns 2). After that, writes and reads hit different rows and settings seem to switch randomly: the situation overview appears and disappears. Rebuild the environment with `down -v` to recover. Repeat runs with `--workers=1`.
- **Warm up the dev server.** The first request after the container starts takes 6 to 9 seconds (compile). The default test timeout is 30 seconds, so the first test of a cold environment can fail. Request `/` once with `curl` and use `--timeout=120000` on slow machines.
- One run of `lagebild.spec.ts` takes about 25 to 45 seconds on a warm environment.

## Rules when writing tests

- **Wait for hydration before operating a control.** React attaches its handlers after the page has loaded. `selectOption` before that does nothing and the test fails later with a misleading message. Wait until the element has a React property:

  ```ts
  await page.waitForFunction((id) => {
    const el = document.querySelector(`[data-testid="${id}"]`)
    return !!el && Object.keys(el).some((key) => key.startsWith('__reactProps'))
  }, 'lagebild-bar-hours-a')
  ```

- **Do not change the address twice in quick succession.** Opening a group calls `history.replaceState`, the selects call `router.replace`. Directly one after the other, they can overtake each other and the second change is lost (seen in about one of four runs on a fresh environment, not when operated by hand). Test them in separate steps.
- **A change by `router.replace` is only visible after the server has rendered the page.** On the dev server this can take several seconds. Give `toHaveURL` and the following assertions a longer timeout (`{ timeout: 30_000 }`).
- **Reset global settings** in `afterAll`, also when the test fails.
- **Unique names**: `Date.now()` in names of groups and services, and select by name, not by position.
- **The dev server in the container writes to your working directory.** By default Payload rewrites `src/payload-types.ts` and `src/app/(payload)/admin/importMap.js` while it runs, in the language of the interface. The test compose file sets `PAYLOAD_AUTO_GENERATE=false`, so a test run does not change tracked files. If you start the dev server by hand, run `git status` afterwards and restore these two files instead of committing them.
- **Language**: The test compose file starts the application with `DEFAULT_LANGUAGE=en`, because the upstream specs read English texts ("Page Not Found", "Past Incidents"). English is also the default. The explicit setting keeps a `DEFAULT_LANGUAGE` from a local `.env` out of the test run: with German, 11 of them fail. Specs written in this fork accept both languages (`/(Letzte|Last) 24 (Stunden|hours)/`), so they pass in either setting.

## Measuring performance and memory

The situation overview calculates a bar per service on every request of the start page (`force-dynamic`). With a few hundred services, work per service adds up quickly: an earlier version needed about 11 seconds per request and exceeded the memory limit of a small container. Measure before and after a change that adds work per service.

**Calculation time** (one-off script, `tsx` is part of the dev dependencies):

```ts
// measure.ts, run with: node_modules/.bin/tsx measure.ts
import { computeBarRuns, computeBarWindow } from './src/lib/lagebild'

const now = Date.now()
const timeline = [{ at: now - 3 * 3600_000, status: 'operational' as const }]
const window = computeBarWindow(now)
const t0 = performance.now()
for (let i = 0; i < 200; i++) computeBarRuns([timeline], window) // 200 timelines, a large installation
console.log(`${(performance.now() - t0).toFixed(0)} ms`)
```

Reference values for 200 timelines on a development machine: about 11 s with the first implementation, about 650 ms after the first optimization, about 16 ms with the current strokes. Do not format times per slot on the server: `formatTime` costs about 0.6 ms per call.

**Memory under load** (container with limit, here the test environment of the deployment project):

```bash
docker stats --no-stream --format '{{.MemUsage}}' yasp-app          # memory against the limit
docker exec yasp-app curl -s -o /dev/null http://localhost:3000/    # one request inside the container
docker inspect yasp-app --format 'RestartCount={{.RestartCount}} OOMKilled={{.State.OOMKilled}}'
docker events --since 60m --until 0s --filter container=yasp-app --filter event=oom   # empty = no kill
```

Increase the load in small steps and stop at about 80 % of the limit. A container **without** a limit grew much more than one with a limit under a similar load (observed: 1.2 GiB without, below 300 MiB with a 768 MiB limit), so measure in the setting that has the limit.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| "Application failed to start after 60 attempts", empty logs | `npm install` in the container fails or is still running | `docker logs yasp-test-app-1`, see the proxy section |
| Situation overview appears and disappears between runs | Row of the settings exists twice | `down -v`, rebuild, no parallel repeats |
| First test times out, later ones pass | Cold dev server | Warm up with `curl`, raise `--timeout` |
| `toHaveURL` never matches after `selectOption` | Not hydrated yet, or two quick address changes | Wait for hydration, separate the steps |
| Test passes alone, fails in the full run | Test depends on global settings of another test | Set the settings it needs at its start |
| Many tests fail with "element not found" for English texts | Application runs in another language (`DEFAULT_LANGUAGE` set, for example in `.env`) | Use `docker-compose.test.yml`, or set `DEFAULT_LANGUAGE=en` when you start the dev server by hand |
