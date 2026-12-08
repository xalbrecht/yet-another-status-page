import { resolveAvailabilityTarget, type Timeline } from '@/lib/availability'
import { isServiceActive } from '@/lib/service-lifecycle'
import { buildGroupSheet, type GroupSheetData } from '@/lib/report/group-sheet'
import { heatClass, type HeatLevel } from '@/lib/report/heat'
import type { MaintenanceKind } from '@/lib/maintenance-kind'
import { computeServiceMetrics, type MaintenanceWindow, type ServiceMetrics } from '@/lib/report/metrics'
import { maintenanceModesOf, type ReportParams } from '@/lib/report/params'
import { periodMonths, type ReportPeriod } from '@/lib/report/period'

/**
 * Berichtsdaten aus den Verläufen der Dienste. Reine Funktion ohne Datenbankzugriff.
 * Gruppen- und Gesamtwert sind der Mittelwert der Dienste, jeder gleich gewichtet.
 */
export type ReportInput = {
  period: ReportPeriod
  previous: ReportPeriod
  /** die 12 Monate des Verlaufs, aufsteigend */
  months: ReportPeriod[]
  params: ReportParams
  globalTarget: number
  groups: Array<{ id: number; name: string; target?: number | null }>
  services: Array<{
    id: number
    name: string
    groupId: number
    target?: number | null
    timeline: Timeline
    windows: MaintenanceWindow[]
    /** Beginn des Dienstes (Beginn des Tages). Fehlt er, gilt der Dienst als immer aktiv. */
    startsAt?: number
    /** Ende des Dienstes (Ende des Tages, der Endtag zählt mit). Fehlt es, ist der Dienst offen. */
    endsAt?: number | null
  }>
  footnotes: { unsure: number; withoutService: number }
  now: number
  timeZone: string
  locale: string
}

export type RankingRow = {
  serviceId: number
  name: string
  groupName: string
  availability: number | null
  previousAvailability: number | null
  /** Ausfallzeit, wie sie in den Wert eingeht (bei Wartungsart B einschließlich der Wartung) */
  downMs: number
  outageCount: number
  longestOutageMs: number
  /** Anteil der Wartung an `downMs`: die Zeit der Wartungsarten mit Rechenart B */
  maintenanceDownMs: number
  /** Wartungszeit je Art der Wartung */
  maintenanceByKind: Record<MaintenanceKind, number>
  /** Dauer „Beeinträchtigung“ und Wartungszeit im Zeitraum (für den Export) */
  degradedMs: number
  maintenanceMs: number
  /** einzelne Ausfälle im Zeitraum, aneinandergrenzende zusammengefasst */
  outages: Array<{ from: number; to: number; status: 'partial' | 'major' }>
  target: number
  belowTarget: boolean
  history: Array<number | null>
  /** Die Lebenszeit des Dienstes berührt den Berichtszeitraum. Sonst hat der Dienst keinen Wert. */
  activeInPeriod: boolean
  /** Der Dienst ist am Berichtsdatum aktiv. */
  activeToday: boolean
  /** Ende des Dienstes, wenn es zum Berichtsdatum überschritten ist, sonst `null`. */
  endedAt: number | null
}

/** Eintrag der Gruppenliste: Gruppenwert als Mittelwert der Dienste, `level` ist die Farbstufe der Wärmekarte. */
export type GroupListEntry = {
  id: number
  name: string
  serviceCount: number
  availability: number | null
  target: number
  level: HeatLevel
}

export type ReportData = {
  /** Text bei ungültiger Eingabe, die übrigen Felder sind dann leer */
  error?: string
  scope: { groupId: number | null; groupName: string | null; serviceCount: number }
  kpis: {
    availability: number | null
    previousAvailability: number | null
    downMs: number
    previousDownMs: number
    affectedServices: number
    serviceCount: number
    outageCount: number
    longestOutage: { ms: number; serviceName: string } | null
    degradedMs: number
    maintenanceMs: number
    maintenanceByKind: Record<MaintenanceKind, number>
    monthsMet: number
    monthsTotal: number
    target: number
  }
  weakest: RankingRow[]
  trend: Array<{ key: string; label: string; availability: number | null }>
  heat: {
    columns: Array<{ key: string; label: string }>
    /** `endedAt`: Ende des Dienstes, wenn es zum Berichtsdatum überschritten ist (nur Zeilen eines Dienstes im Gruppenblatt). */
    rows: Array<{ name: string; values: Array<number | null>; total?: boolean; endedAt?: number | null }>
  }
  ranking: RankingRow[]
  /** alle Gruppen mit Diensten, schwächste zuerst, unabhängig von der Gruppenwahl */
  groupList: GroupListEntry[]
  /** Störungen des letzten Monats im Zeitraum, nur bei gewählter Gruppe */
  sheet: GroupSheetData | null
  footnotes: { unsure: number; withoutService: number }
}

const mean = (values: Array<number | null>): number | null => {
  const known = values.filter((value): value is number => value !== null)
  return known.length === 0 ? null : known.reduce((sum, value) => sum + value, 0) / known.length
}

type ReportService = ReportInput['services'][number]

/** Parameter für `computeServiceMetrics`: das Ende ist der letzte Tag, gewertet wird bis zu dessen Ende. */
const lifetimeOf = (service: ReportService) => ({
  activeFrom: service.startsAt,
  activeTo: service.endsAt == null ? null : service.endsAt + 1,
})

/** Berührt die Lebenszeit des Dienstes den Zeitraum? Ohne Angaben gilt der Dienst als immer aktiv. */
const activeInPeriod = (service: ReportService, range: ReportPeriod): boolean =>
  (service.startsAt ?? Number.NEGATIVE_INFINITY) < range.end && (service.endsAt ?? Number.POSITIVE_INFINITY) >= range.start

const emptyData = (input: ReportInput, error: string): ReportData => ({
  error,
  scope: { groupId: null, groupName: null, serviceCount: 0 },
  kpis: {
    availability: null,
    previousAvailability: null,
    downMs: 0,
    previousDownMs: 0,
    affectedServices: 0,
    serviceCount: 0,
    outageCount: 0,
    longestOutage: null,
    degradedMs: 0,
    maintenanceMs: 0,
    maintenanceByKind: { sla: 0, additional: 0 },
    monthsMet: 0,
    monthsTotal: 0,
    target: input.globalTarget,
  },
  weakest: [],
  trend: [],
  heat: { columns: [], rows: [] },
  ranking: [],
  groupList: [],
  sheet: null,
  footnotes: input.footnotes,
})

/**
 * Alle Gruppen mit Diensten, schwächste zuerst, unabhängig von der Gruppenwahl. Braucht je Dienst nur den Wert des
 * Zeitraums, nicht Verlauf, Wärmekarte und Rangliste: die Auswahl der Standardgruppe muss dafür nicht den ganzen
 * Gesamtbericht berechnen (`buildGroupList`).
 */
function groupListOf(input: Omit<ReportInput, 'footnotes'>, periodValue: (service: ReportInput['services'][number]) => number | null): GroupListEntry[] {
  return input.groups
    .flatMap((group) => {
      const members = input.services.filter((service) => service.groupId === group.id)
      if (members.length === 0) return []
      const availability = mean(members.map(periodValue))
      const countedMembers = members.filter((service) => activeInPeriod(service, input.period))
      const groupTarget = resolveAvailabilityTarget({ group: group.target, global: input.globalTarget })
      return [{ id: group.id, name: group.name, serviceCount: countedMembers.length, availability, target: groupTarget, level: heatClass(availability, groupTarget) }]
    })
    .sort((a, b) => {
      if (a.availability === null || b.availability === null) {
        return Number(a.availability === null) - Number(b.availability === null) || a.name.localeCompare(b.name, input.locale)
      }
      return a.availability - b.availability || a.name.localeCompare(b.name, input.locale)
    })
}

/** Nur die Gruppenliste, ohne den übrigen Bericht. Ergibt dasselbe wie `buildReport(input).groupList`. */
export function buildGroupList(input: Omit<ReportInput, 'footnotes'>): GroupListEntry[] {
  const { params, period, now, locale, timeZone } = input
  const parts = periodMonths(period, now, locale, timeZone)
  const value = (service: ReportInput['services'][number]): number | null => {
    const metricsIn = (range: ReportPeriod) => computeServiceMetrics({ timeline: service.timeline, windows: service.windows, start: range.start, end: range.end, mode: maintenanceModesOf(params), ...lifetimeOf(service) })
    if (params.calc === 'monthly' && parts.length > 0) return mean(parts.map((part) => metricsIn(part).availability))
    return metricsIn(period).availability
  }
  return groupListOf(input, value)
}

export function buildReport(input: ReportInput): ReportData {
  const { params, period, previous, months, now, locale, timeZone } = input
  const groupById = new Map(input.groups.map((group) => [group.id, group]))

  let scopeGroup: ReportInput['groups'][number] | null = null
  if (params.group) {
    scopeGroup = input.groups.find((group) => String(group.id) === params.group) ?? null
    if (!scopeGroup) return emptyData(input, 'Die gewählte Gruppe wurde nicht gefunden.')
  }
  const services = input.services.filter((service) => !scopeGroup || service.groupId === scopeGroup.id)

  const metricsFor = (service: ReportInput['services'][number], range: ReportPeriod): ServiceMetrics =>
    computeServiceMetrics({ timeline: service.timeline, windows: service.windows, start: range.start, end: range.end, mode: maintenanceModesOf(params), ...lifetimeOf(service) })

  // Die Zerlegung in Monate ist teuer und gilt für alle Dienste: einmal je Zeitraum berechnen
  const periodParts = periodMonths(period, now, locale, timeZone)
  const previousParts = periodMonths(previous, now, locale, timeZone)

  /** Wert eines Dienstes für einen Zeitraum: Rechenart 1 ein Wert, Rechenart 2 Mittel der Monatswerte */
  const valueFor = (service: ReportInput['services'][number], range: ReportPeriod, parts: ReportPeriod[]): number | null => {
    if (params.calc === 'monthly' && parts.length > 0) return mean(parts.map((part) => metricsFor(service, part).availability))
    return metricsFor(service, range).availability
  }

  const periodValues = new Map<number, number | null>()
  const periodValue = (service: ReportInput['services'][number]): number | null => {
    if (!periodValues.has(service.id)) periodValues.set(service.id, valueFor(service, period, periodParts))
    return periodValues.get(service.id) ?? null
  }

  // Gezählt werden nur Dienste, die im Zeitraum aktiv waren: „x von y“ im Bericht bezieht sich darauf
  const countedServices = services.filter((service) => activeInPeriod(service, period)).length

  const target = scopeGroup ? resolveAvailabilityTarget({ group: scopeGroup.target, global: input.globalTarget }) : input.globalTarget

  const modes = maintenanceModesOf(params)
  const rows = services.map((service) => {
    const group = groupById.get(service.groupId)
    const whole = metricsFor(service, period)
    const availability = periodValue(service)
    const serviceTarget = resolveAvailabilityTarget({ service: service.target, group: group?.target, global: input.globalTarget })
    const row: RankingRow = {
      serviceId: service.id,
      name: service.name,
      groupName: group?.name ?? '',
      availability,
      previousAvailability: valueFor(service, previous, previousParts),
      downMs: whole.downMs,
      outageCount: whole.outages.length,
      longestOutageMs: Math.max(0, ...whole.outages.map((outage) => outage.to - outage.from)),
      maintenanceDownMs: (modes.sla === 'B' ? whole.maintenanceByKind.sla : 0) + (modes.additional === 'B' ? whole.maintenanceByKind.additional : 0),
      maintenanceByKind: whole.maintenanceByKind,
      degradedMs: whole.degradedMs,
      maintenanceMs: whole.maintenanceMs,
      outages: whole.outages,
      target: serviceTarget,
      belowTarget: availability !== null && availability < serviceTarget,
      history: months.map((month) => metricsFor(service, month).availability),
      activeInPeriod: activeInPeriod(service, period),
      activeToday: isServiceActive({ startsAt: service.startsAt ?? 0, endsAt: service.endsAt ?? null }, now),
      endedAt: service.endsAt != null && now > service.endsAt ? service.endsAt : null,
    }
    return { service, whole, row }
  })

  const ranking = rows
    .map((entry) => entry.row)
    .sort((a, b) => {
      if (a.availability === null && b.availability === null) return a.name.localeCompare(b.name, locale)
      if (a.availability === null) return 1
      if (b.availability === null) return -1
      return a.availability - b.availability || b.downMs - a.downMs || a.name.localeCompare(b.name, locale)
    })

  let longestOutage: ReportData['kpis']['longestOutage'] = null
  for (const entry of rows) {
    for (const outage of entry.whole.outages) {
      const ms = outage.to - outage.from
      if (!longestOutage || ms > longestOutage.ms) longestOutage = { ms, serviceName: entry.service.name }
    }
  }

  const monthValues = periodParts.map((part) => mean(services.map((service) => metricsFor(service, part).availability)))
  const monthsTotal = monthValues.filter((value) => value !== null).length
  const monthsMet = monthValues.filter((value) => value !== null && value >= target).length

  const historyOf = (subset: typeof services): Array<number | null> =>
    months.map((month) => mean(subset.map((service) => metricsFor(service, month).availability)))

  const heatRows: ReportData['heat']['rows'] = []
  if (scopeGroup) {
    for (const entry of rows) heatRows.push({ name: entry.row.name, values: entry.row.history, endedAt: entry.row.endedAt })
  } else {
    for (const group of input.groups) {
      const members = services.filter((service) => service.groupId === group.id)
      if (members.length > 0) heatRows.push({ name: group.name, values: historyOf(members) })
    }
  }
  const worstOf = (values: Array<number | null>) => Math.min(...values.map((value) => value ?? Number.POSITIVE_INFINITY))
  heatRows.sort((a, b) => worstOf(a.values) - worstOf(b.values) || a.name.localeCompare(b.name, locale))
  const trendValues = historyOf(services)

  const groupList = groupListOf(input, periodValue)

  const lastMonth = periodParts[periodParts.length - 1]
  const sheet =
    scopeGroup && lastMonth
      ? buildGroupSheet({
          month: lastMonth,
          services: services.map(({ id, name, timeline, windows, startsAt, endsAt }) => ({ id, name, timeline, windows, startsAt, endsAt })),
          mode: modes,
          timeZone,
          locale,
        })
      : null

  return {
    scope: { groupId: scopeGroup?.id ?? null, groupName: scopeGroup?.name ?? null, serviceCount: countedServices },
    kpis: {
      availability: mean(rows.map((entry) => entry.row.availability)),
      previousAvailability: mean(rows.map((entry) => entry.row.previousAvailability)),
      downMs: rows.reduce((sum, entry) => sum + entry.whole.downMs, 0),
      previousDownMs: services.reduce((sum, service) => sum + metricsFor(service, previous).downMs, 0),
      affectedServices: rows.filter((entry) => entry.whole.outages.length > 0).length,
      serviceCount: countedServices,
      outageCount: rows.reduce((sum, entry) => sum + entry.whole.outages.length, 0),
      longestOutage,
      degradedMs: rows.reduce((sum, entry) => sum + entry.whole.degradedMs, 0),
      maintenanceMs: rows.reduce((sum, entry) => sum + entry.whole.maintenanceMs, 0),
      maintenanceByKind: {
        sla: rows.reduce((sum, entry) => sum + entry.whole.maintenanceByKind.sla, 0),
        additional: rows.reduce((sum, entry) => sum + entry.whole.maintenanceByKind.additional, 0),
      },
      monthsMet,
      monthsTotal,
      target,
    },
    weakest: ranking.filter((row) => row.downMs > 0).slice(0, params.topN),
    trend: months.map((month, index) => ({ key: month.key, label: month.label, availability: trendValues[index] })),
    heat: {
      columns: months.map((month) => ({ key: month.key, label: month.label })),
      rows: [{ name: 'Gesamt', values: trendValues, total: true }, ...heatRows],
    },
    ranking,
    groupList,
    sheet,
    footnotes: input.footnotes,
  }
}
