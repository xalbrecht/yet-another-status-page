import { isDemoMode } from '@/lib/demo'
import { buildThemeCss } from '@/lib/theme'

type ThemeSettings = Parameters<typeof buildThemeCss>[0]

/** Akzentfarbe und eigenes CSS der öffentlichen Seiten. Mit den Standardwerten entsteht kein Element (Issue #456). */
export function SiteTheme({ settings }: { settings: ThemeSettings }) {
  // In der Demo kann sich jeder anmelden, eigenes CSS für Besucher wirkt dort deshalb nicht
  const css = buildThemeCss(isDemoMode() ? { ...settings, customCss: null } : settings)
  return css ? <style id="site-theme" dangerouslySetInnerHTML={{ __html: css }} /> : null
}
