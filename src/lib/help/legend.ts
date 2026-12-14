import { randomBytes } from 'node:crypto'
import { expandMarker, markerLines, markerPattern } from './markers'

/**
 * Markierung `<!-- legende -->` (Issue #389): Eine Seite der Hilfe zeigt an dieser Stelle die Legende der Störungsstufen.
 * Der Text bleibt Markdown, die Karte zeichnet der Server beim Aufbau der Seite (`HelpLegend`).
 */
const MARKER = markerPattern('legende')

/**
 * Platzhalter für den Schnitt: ein eigener Absatz, der nach dem Rendern als `<p>…</p>` im HTML steht. Er ist je Aufruf zufällig und
 * kommt im Text der Seite nicht vor, damit kein Seitentext (Wort, Linkziel) mit ihm verwechselt oder verändert wird.
 */
export function newLegendToken(md: string): string {
  let token: string
  do token = `YASPLEGEND${randomBytes(8).toString('hex')}`
  while (md.includes(token))
  return token
}

/** Steht eine Markierungszeile `<!-- legende -->` im Text (nicht in einem Codeblock)? */
export const hasLegendMarker = (md: string): boolean => markerLines(md.split('\n'), MARKER).length > 0

/** Entfernt jede Markierungszeile (FAQ-Seiten, Suche), der Kommentar steht nie als Text auf der Seite. */
export const removeLegend = (md: string): string => expandMarker(md, MARKER, '')

/** Ersetzt jede Markierungszeile durch den Platzhalter, von Leerzeilen umgeben. */
export const placeLegendToken = (md: string, token: string): string => expandMarker(md, MARKER, token)
