/** Öffnender Zaun mit dem Rest der Zeile (Info-Text). Bei Backticks darf der Info-Text keinen Backtick enthalten, sonst ist es Inline-Code. */
const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/
/** Schließender Zaun: nur Zaunzeichen, kein Info-Text. */
const FENCE_CLOSE = /^ {0,3}(`{3,}|~{3,})\s*$/

/** Eine Markierungszeile der Hilfe: `<!-- name -->` allein in der Zeile, bis zu drei Leerzeichen davor. */
export const markerPattern = (name: string): RegExp => new RegExp(`^ {0,3}<!--\\s*${name}\\s*-->\\s*$`)

/** Zeilennummern der Markierung außerhalb von Codeblöcken. */
export function markerLines(lines: string[], marker: RegExp): number[] {
  const found: number[] = []
  let fence: string | null = null
  lines.forEach((line, index) => {
    if (fence) {
      const close = FENCE_CLOSE.exec(line)
      if (close && close[1][0] === fence[0] && close[1].length >= fence.length) fence = null
      return
    }
    // `.` passt nicht auf `\r`: Bei Windows-Zeilenenden würde der Zaun sonst nicht erkannt
    const open = FENCE_OPEN.exec(line.replace(/\r$/, ''))
    if (open && !(open[1][0] === '`' && open[2].includes('`'))) fence = open[1]
    else if (marker.test(line)) found.push(index)
  })
  return found
}

/**
 * Ersetzt jede Markierungszeile durch `replacement`. Ist es leer, entfällt die Zeile, damit der Kommentar nie als Text auf der Seite steht.
 * Sonst steht der Ersatz von Leerzeilen umgeben, sonst hinge der folgende Text am Ersatz.
 */
export function expandMarker(md: string, marker: RegExp, replacement: string): string {
  const lines = md.split('\n')
  const marks = new Set(markerLines(lines, marker))
  if (marks.size === 0) return md
  const blank = (line: string | undefined): boolean => line === undefined || line.trim() === ''
  const out: string[] = []
  lines.forEach((line, index) => {
    if (!marks.has(index)) {
      out.push(line)
      return
    }
    if (replacement === '') {
      // Die Zeile entfällt. Stehen Leerzeilen davor und danach, bleibt nur eine, der übrige Text der Seite bleibt unberührt.
      if (blank(lines[index - 1]) && blank(lines[index + 1]) && index + 1 < lines.length) marks.add(index + 1)
      return
    }
    if (index > 0 && !blank(out[out.length - 1])) out.push('')
    out.push(replacement)
    if (!blank(lines[index + 1])) out.push('')
  })
  return out.join('\n')
}
