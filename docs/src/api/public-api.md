# Public API (`/api/v1`)

Read-only, unauthenticated JSON API. See [Overview](overview.md) for conventions shared by all endpoints; every instance serves its OpenAPI document at `/api/v1/openapi.json`.

Base URL:

```
https://your-status-page.com/api/v1
```

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/status` | Overall status, services by group, unresolved incidents, upcoming and in-progress maintenances |
| GET | `/incidents` | List incidents (paginated, newest first) |
| GET | `/incidents/{shortId}` | Single incident |
| GET | `/maintenances` | List maintenances (paginated) |
| GET | `/maintenances/{shortId}` | Single maintenance |
| GET | `/services` | All services with status and group |
| GET | `/groups` | Service groups as shown on the status page, with icon, worst status and number of services |
| GET | `/availability` | Availability in percent per group and service, as shown in the situation overview |

### `GET /status`

One call for "what is going on right now". Suited for badges, dashboards and bots.

```bash
curl https://your-status-page.com/api/v1/status?pretty
```

```json
{
  "data": {
    "status": "degraded",
    "message": null,
    "siteName": "Example",
    "serviceGroups": [
      {
        "slug": "core",
        "name": "Core",
        "description": null,
        "icon": "Server",
        "status": "degraded",
        "services": [
          { "slug": "api", "name": "API", "shortCode": "API1", "description": null, "status": "degraded", "maintenance": false, "updatedAt": "2026-10-03T08:12:00.000Z" }
        ]
      }
    ],
    "activeIncidents": [ { "shortId": "k3j9x2ab", "title": "Elevated API latency", "status": "monitoring", "...": "..." } ],
    "activeMaintenances": [ { "shortId": "m8s0qz1p", "title": "Database upgrade", "status": "upcoming", "...": "..." } ]
  }
}
```

`status` is the worst status of any service (`major` > `partial` > `degraded` > `maintenance` > `operational`), or `maintenance` when the operator enabled maintenance mode.

The field `maintenance` of a service is `true` while a maintenance with the status `in_progress` names the service. The `status` of the service does not change because of it.

### Searching services

`/services` and `/status` accept these parameters. All given values must match.

| Parameter | Description |
|-----------|-------------|
| `shortCode` | The service with this [short code](../admin/services.md#short-code), 4 characters `A–Z`, `0–9`. Other formats answer `400` |
| `service` | The service with this slug |
| `name` | The service with exactly this name |
| `group` | Services of the group with this name or slug |

```bash
curl "https://your-status-page.com/api/v1/services?shortCode=MAIL"
curl "https://your-status-page.com/api/v1/status?group=core"
```

On `/services` no match gives an empty list. On `/status` the answer keeps its structure and contains only the matching services and their incidents and maintenances; `status` is computed from these services (maintenance mode and `message` apply as always). No match on `/status` answers `404`, so a typo never looks like "operational".

### `GET /incidents`

| Parameter | Values | Description |
|-----------|--------|-------------|
| `status` | `active`, `resolved`, `investigating`, `identified`, `monitoring` | `active` = everything except `resolved` |
| `service` | service slug | Only incidents affecting this service |
| `shortCode` | 4 characters `A–Z`, `0–9` | Only incidents affecting the service that carries this short code now |
| `from`, `to` | ISO 8601 | Created within this window |
| `page`, `limit` | integers, `page` ≥ 1, `limit` 1 to 100 | Pagination (defaults `1`, `25`). Other values answer `400` |

```bash
# Unresolved incidents affecting the API
curl "https://your-status-page.com/api/v1/incidents?status=active&service=api"
```

Incident shape:

```json
{
  "shortId": "k3j9x2ab",
  "title": "Elevated API latency",
  "status": "monitoring",
  "url": "https://your-status-page.com/i/k3j9x2ab",
  "affectedServices": [ { "slug": "api", "name": "API" } ],
  "updates": [
    { "status": "monitoring", "message": "A fix has been deployed.", "createdAt": "2026-10-03T08:40:00.000Z" },
    { "status": "investigating", "message": "We are investigating.", "createdAt": "2026-10-03T08:12:00.000Z" }
  ],
  "createdAt": "2026-10-03T08:12:00.000Z",
  "updatedAt": "2026-10-03T08:40:00.000Z",
  "resolvedAt": null
}
```

`updates` are ordered newest first; `status` always equals the status of the newest update.

### `GET /maintenances`

| Parameter | Values | Description |
|-----------|--------|-------------|
| `status` | `active`, `upcoming`, `in_progress`, `completed`, `cancelled` | `active` = `upcoming` + `in_progress` |
| `service` | service slug | Only maintenances affecting this service |
| `shortCode` | 4 characters `A–Z`, `0–9` | Only maintenances affecting the service that carries this short code now |
| `from` | ISO 8601 | Maintenances that end (or start) at or after this time |
| `to` | ISO 8601 | Maintenances that start at or before this time |
| `page`, `limit` | integers, `page` ≥ 1, `limit` 1 to 100 | Pagination (defaults `1`, `25`). Other values answer `400` |

Active and upcoming lists are sorted by start time ascending; all other lists newest start first.

```bash
# Upcoming and ongoing maintenances
curl "https://your-status-page.com/api/v1/maintenances?status=active"

# Everything touching the next 7 days
curl "https://your-status-page.com/api/v1/maintenances?from=2026-10-03T00:00:00Z&to=2026-10-10T00:00:00Z"
```

Maintenance shape:

```json
{
  "shortId": "m8s0qz1p",
  "title": "Database upgrade",
  "status": "upcoming",
  "url": "https://your-status-page.com/m/m8s0qz1p",
  "descriptionHtml": "<p>We are upgrading to <strong>PostgreSQL 17</strong>.</p>",
  "descriptionText": "We are upgrading to PostgreSQL 17.",
  "scheduledStartAt": "2026-10-05T02:00:00.000Z",
  "scheduledEndAt": "2026-10-05T04:00:00.000Z",
  "duration": "~2 hours",
  "affectedServices": [ { "slug": "api", "name": "API" } ],
  "updates": [],
  "createdAt": "2026-10-01T09:00:00.000Z",
  "updatedAt": "2026-10-01T09:00:00.000Z",
  "completedAt": null,
  "cancelledAt": null
}
```

### `GET /services`

`shortCode` is `null` for a service without one. The entries of `affectedServices` in incidents and maintenances carry it too.

```json
{
  "data": [
    { "slug": "api", "name": "API", "shortCode": "API1", "description": null, "status": "operational", "maintenance": false, "group": { "slug": "core", "name": "Core" }, "updatedAt": "2026-10-03T08:12:00.000Z" }
  ]
}
```

## Examples

JavaScript, polling with conditional requests:

```js
let etag
async function poll() {
  const res = await fetch('https://your-status-page.com/api/v1/status', {
    headers: etag ? { 'If-None-Match': etag } : {},
  })
  if (res.status === 304) return
  etag = res.headers.get('ETag')
  const { data } = await res.json()
  console.log(data.status, data.activeIncidents.length)
}
setInterval(poll, 60_000)
```

Shell, next maintenance window:

```bash
curl -s "https://your-status-page.com/api/v1/maintenances?status=active&limit=1" \
  | jq -r '.data[0] | "\(.title): \(.scheduledStartAt) – \(.scheduledEndAt // "open end")"'
```

Generate a typed client from the spec:

```bash
npx openapi-typescript https://your-status-page.com/api/v1/openapi.json -o status-api.d.ts
```

### `GET /groups`

The service groups the status page shows, in display order. Use it when you only need the groups and not every service (`/status` carries the services as well). A group without a displayed service is left out, as on the page and in `/status`.

```json
{
  "data": [
    { "slug": "core", "name": "Core", "description": null, "icon": "Server", "status": "degraded", "serviceCount": 4 }
  ]
}
```

| Field | Description |
|-------|-------------|
| `icon` | Icon of the group in the situation overview on the status page (a [Lucide](https://lucide.dev) icon name) |
| `status` | Worst status among the services in this group |
| `serviceCount` | Number of services the status page shows in this group |

`serviceGroups` in `GET /status` carries the same `icon`.
### `GET /availability`

The percentages the situation overview of the status page shows for every group and service. The values come from the same calculation and the same cache as the start page, so both show the same numbers for the same period.

| Parameter | Values | Description |
|-----------|--------|-------------|
| `period` | `14`, `30`, `90`, `180`, `365` | Length of the period in days (default `14`). Any other value answers `400`. |

```bash
curl "https://your-status-page.com/api/v1/availability?period=30&pretty"
```

```json
{
  "data": {
    "periodDays": 30,
    "computedAt": "2026-10-03T08:12:00.000Z",
    "groups": [
      {
        "slug": "core",
        "name": "Core",
        "availability": 99.87,
        "services": [
          { "slug": "api", "name": "API", "availability": 99.87 },
          { "slug": "web", "name": "Web", "availability": 100 }
        ]
      }
    ]
  }
}
```

- `availability` is the share of the known time in which the service had neither a partial nor a major outage. Degraded and maintenance count as available. The value is rounded down to two decimals, like on the page: 99.996 appears as 99.99, never as 100.
- A group counts as unavailable while at least one of its services has a partial or major outage.
- `availability` is `null` when no status is known in the period. A service whose log is shorter than the period is calculated over the time known.
- `computedAt` is the time of the calculation. The status page keeps it for the duration of the setting "Cache of the situation overview" (default one minute), a change to a service or group discards it at once.
- The bars of the situation overview are display only and not part of the response.
- The answer `404` means the operator shows the plain list instead of the situation overview. The page shows no percentages then, so the API names none either.

The first call per period after the cache expired calculates the values and waits for the result. With a long log and many services this takes several seconds (for the period of 365 days longest), later calls answer from the cache. Callers that query once a minute should set a timeout of at least 30 seconds or use a shorter period.
