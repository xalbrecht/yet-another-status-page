// Laufband und Kennzeichnung der Umgebung (Issue #398). Reine Logik ohne Abhängigkeiten, damit Server, Admin und Test
// dieselben Regeln nutzen.

export const TICKER_STYLES = ['info', 'hint', 'warn', 'ok', 'neutral'] as const
export type TickerStyle = (typeof TICKER_STYLES)[number]

export const TICKER_SPEEDS = ['slow', 'normal', 'fast'] as const
export type TickerSpeed = (typeof TICKER_SPEEDS)[number]

export const TICKER_ENVIRONMENTS = ['none', 'test', 'dev'] as const
export type TickerEnvironment = (typeof TICKER_ENVIRONMENTS)[number]

/** Seitenarten, auf denen das Laufband erscheint: Startseite, Störung und Wartung, Verlauf, Admin-Bereich. */
export type TickerPage = 'home' | 'incident' | 'history' | 'admin'

export const TICKER_MAX_LENGTH = 280
/** Cookie, in dem ein geschlossenes Laufband den Schlüssel seines Textes merkt (bis zum Ende der Sitzung). */
export const TICKER_DISMISS_COOKIE = 'ticker_dismissed'
/** Bis zu dieser Länge steht der Text ruhig in der Mitte, ein Band mit kurzem Text zeigt sonst nur Leerraum. */
export const TICKER_STATIC_MAX = 70

/** Pixel je Sekunde. */
const SPEED_PPS: Record<TickerSpeed, number> = { slow: 40, normal: 70, fast: 110 }
/** Grobe Breite eines Zeichens und Abstand zwischen zwei Wiederholungen in Pixel (siehe `Ticker.css`). */
const CHAR_PX = 8
const GAP_PX = 96
/** Breiteste Anzeige, die das Band ohne Lücke füllen soll (Pixel). */
const VIEWPORT_MAX_PX = 2560

/** Felder des Globals `ticker`. Alles optional: vor dem ersten Speichern fehlen die Werte. */
export type TickerData = {
  enabled?: boolean | null
  text?: string | null
  style?: string | null
  speed?: string | null
  showOnHome?: boolean | null
  showOnIncident?: boolean | null
  showOnHistory?: boolean | null
  showOnAdmin?: boolean | null
  dismissible?: boolean | null
  showFrom?: string | null
  showUntil?: string | null
  link?: string | null
  environment?: string | null
}

export type TickerView = {
  text: string
  style: TickerStyle
  speed: TickerSpeed
  /** Der Text läuft (länger als `TICKER_STATIC_MAX`), sonst steht er still. */
  running: boolean
  /** Wie oft der Text in jeder Hälfte des Bandes steht, damit das Band auch auf breiten Bildschirmen keine Lücke zeigt. */
  copies: number
  /** Dauer eines Durchlaufs (eine Hälfte des Bandes) in Sekunden, eine Stelle nach dem Komma. */
  duration: number
  link: string | null
  dismissible: boolean
  /** Kennung des Textes, damit ein geschlossenes Laufband bei neuem Text wieder erscheint. */
  key: string
}

const FLAG: Record<TickerPage, keyof TickerData> = {
  home: 'showOnHome',
  incident: 'showOnIncident',
  history: 'showOnHistory',
  admin: 'showOnAdmin',
}

function pick<T extends string>(list: readonly T[], value: unknown, fallback: T): T {
  return list.find((x) => x === value) ?? fallback
}

/** Zeitpunkt aus einem ISO-Text, ungültig oder leer: kein Zeitpunkt. */
function instant(value: string | null | undefined): number | null {
  if (!value) return null
  const ms = Date.parse(value)
  return Number.isNaN(ms) ? null : ms
}

/** Text in einer Zeile: Zeilenumbrüche und Mehrfachleerzeichen werden zu einem Leerzeichen, auf die Höchstlänge gekürzt. */
function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, TICKER_MAX_LENGTH)
}

/** Nur http, https und Pfade der eigenen Seite. `javascript:` und `//host` und `/\host` (Browser lesen den Rückwärtsschrägstrich wie `/`) fallen weg. */
export function safeTickerLink(link: string | null | undefined): string | null {
  const value = (link ?? '').trim()
  if (/^https?:\/\/[^\s]+$/i.test(value)) return value
  if (/^\/(?![\/\\])[^\s\\]*$/.test(value)) return value
  return null
}

/** Kurze Kennung aus Text und Stil (djb2), nur Kleinbuchstaben und Ziffern. */
export function tickerKey(text: string, style: string): string {
  let h = 5381
  for (const ch of `${style}|${text}`) h = ((h << 5) + h + (ch.codePointAt(0) ?? 0)) >>> 0
  return h.toString(36)
}

/**
 * Das Laufband für eine Seitenart, oder null, wenn dort nichts erscheint: ausgeschaltet, ohne Text, außerhalb des
 * Zeitfensters oder für diese Seitenart abgewählt. Fehlende Werte gelten als Vorgabe: Information, normal, schließbar, alle Seiten.
 */
export function tickerFor(data: TickerData | null | undefined, page: TickerPage, now: Date = new Date()): TickerView | null {
  if (!data?.enabled) return null
  const text = oneLine(data.text ?? '')
  if (!text) return null
  if (data[FLAG[page]] === false) return null
  const from = instant(data.showFrom)
  const until = instant(data.showUntil)
  if (from !== null && now.getTime() < from) return null
  if (until !== null && now.getTime() > until) return null
  const style = pick(TICKER_STYLES, data.style, 'info')
  const speed = pick(TICKER_SPEEDS, data.speed, 'normal')
  const width = text.length * CHAR_PX + GAP_PX
  const copies = Math.max(1, Math.ceil(VIEWPORT_MAX_PX / width))
  const duration = Math.round(((copies * width) / SPEED_PPS[speed]) * 10) / 10
  return {
    text,
    style,
    speed,
    running: text.length > TICKER_STATIC_MAX,
    copies,
    duration,
    link: safeTickerLink(data.link),
    dismissible: data.dismissible !== false,
    key: tickerKey(text, style),
  }
}

/** Kennzeichnung der Umgebung: gilt unabhängig von Schalter, Text und Zeitfenster. */
export function environmentOf(data: TickerData | null | undefined): Exclude<TickerEnvironment, 'none'> | null {
  const value = pick(TICKER_ENVIRONMENTS, data?.environment, 'none')
  return value === 'none' ? null : value
}
