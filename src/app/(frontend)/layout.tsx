import { ViewTransition } from 'react'
import { inter } from '@/lib/fonts'
import { getSettings } from '@/lib/payload'
import { isDemoMode } from '@/lib/demo'
import { buildThemeCss } from '@/lib/theme'
import { getMediaUrl } from '@/lib/utils'
import { indexingAllowed } from '@/lib/robots'
import { ThemeProvider } from '@/components/theme-provider'
import type { Media } from '@/payload-types'
import type { Metadata } from 'next'
import './globals.css'
import { getTranslators } from '@/lib/i18n/server'
import { I18nProvider } from '@/lib/i18n/client'
import { HelpAvailableProvider } from '@/components/help/HelpAvailable'
import { loadHelpIndex, visiblePages } from '@/lib/help/store'
import { EnvironmentBar } from '@/components/ticker/TickerBar'

export const dynamic = 'force-dynamic'

function getMediaMimeType(media: number | Media | null | undefined): string | undefined {
  if (!media) return undefined
  if (typeof media === 'number') return undefined
  return media.mimeType || undefined
}

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings()

  const faviconUrl = getMediaUrl(settings.favicon) || '/default-favicon.png'
  const faviconMimeType = getMediaMimeType(settings.favicon)

  const icons: Metadata['icons'] = {}
  
  if (faviconUrl === '/default-favicon.png') {
    icons.icon = { url: faviconUrl, type: 'image/png' }
  } else if (faviconMimeType?.includes('svg') || faviconUrl.endsWith('.svg')) {
    icons.icon = { url: faviconUrl, type: 'image/svg+xml' }
  } else if (faviconMimeType?.includes('ico') || faviconUrl.endsWith('.ico')) {
    icons.icon = { url: faviconUrl, type: 'image/x-icon' }
  } else {
    icons.icon = faviconUrl
  }

  return {
    title: {
      default: settings.metaTitle || `${settings.siteName} Status`,
      template: `%s | ${settings.siteName}`,
    },
    description: settings.metaDescription || `Real-time status and incident updates for ${settings.siteName} services`,
    icons,
    robots: indexingAllowed(settings) ? undefined : { index: false, follow: false },
    alternates: {
      types: {
        'application/atom+xml': '/feed.atom',
        'text/calendar': '/maintenances.ics',
      },
    },
  }
}

export default async function FrontendLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const { lang, dictionary } = getTranslators()
  const settings = await getSettings()
  // In der Demo kann sich jeder anmelden, eigenes CSS für Besucher wirkt dort deshalb nicht
  const themeCss = buildThemeCss(isDemoMode() ? { ...settings, customCss: null } : settings)
  const helpAvailable = visiblePages(await loadHelpIndex(lang), 'public', { kind: 'anon' }).length > 0
  return (
    <html lang={lang} className={inter.variable} suppressHydrationWarning>
      <body>
        {themeCss && <style id="site-theme" dangerouslySetInnerHTML={{ __html: themeCss }} />}
        <I18nProvider dictionary={dictionary}>
          <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
            <HelpAvailableProvider available={helpAvailable}>
              <EnvironmentBar />
              <ViewTransition>{children}</ViewTransition>
            </HelpAvailableProvider>
          </ThemeProvider>
        </I18nProvider>
      </body>
    </html>
  )
}
