import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { headers } from 'next/headers'
import { TickerBar } from '@/components/ticker/TickerBar'
import { Header } from '@/components/status/Header'
import { Footer } from '@/components/status/Footer'
import { HelpLayout } from '@/components/help/HelpLayout'
import { getTranslators } from '@/lib/i18n/server'
import { resolveDateTimeConfig } from '@/lib/datetime'
import { autoRefreshProps } from '@/lib/auto-refresh'
import { getCachedPayload, getSettings } from '@/lib/payload'
import { getMediaUrl } from '@/lib/utils'
import { loadHelpIndex, readPage, visiblePages, type Viewer } from '@/lib/help/store'
import { matches } from '@/lib/help/search'
import { hasInternalContacts } from '@/lib/help/contacts'
import { contactContext } from '@/lib/help/contacts-load'
import { viewerFromHeaders } from '@/lib/help/viewer'
import { chapterLinks, faqIntro, plainText, renderMarkdown, renderMarkdownParts, splitFaq } from '@/lib/help/render'
import { HelpLegend } from '@/components/help/HelpLegend'

export const dynamic = 'force-dynamic'
export const revalidate = 0

type PageProps = { params: Promise<{ id?: string[] }>; searchParams: Promise<{ q?: string | string[] }> }

const anon: Viewer = { kind: 'anon' }

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { t, lang } = getTranslators()
  const id = (await params).id?.[0]
  const index = await loadHelpIndex(lang)
  const title = visiblePages(index, 'public', anon).find((page) => page.id === id)?.title
  return { title: title ?? t('help.metaTitle') }
}

/** Öffentliche Hilfe (Issue #366): Kapitel und FAQ aus dem Hilfeordner, ohne Anmeldung. Admin-Seiten erscheinen hier nie. */
export default async function HelpPage({ params, searchParams }: PageProps) {
  const { t, lang } = getTranslators()
  const { id: segments } = await params
  if (segments && segments.length > 1) notFound()
  const rawQuery = (await searchParams).q
  const query = (Array.isArray(rawQuery) ? rawQuery[0] : rawQuery)?.slice(0, 200) ?? ''

  const settings = await getSettings()
  const contacts = contactContext(settings, t)
  // Ein Konto wird nur gesucht, wenn es interne Kontakte gibt: Sonst braucht die öffentliche Hilfe keine Anmeldeprüfung.
  const viewer: Viewer = hasInternalContacts(contacts) ? await viewerFromHeaders(await getCachedPayload(), await headers()) : anon

  const index = await loadHelpIndex(lang)
  const pages = visiblePages(index, 'public', anon)
  if (pages.length === 0) notFound()
  const page = await readPage(index, segments?.[0] ?? pages[0].id, 'public', viewer, contacts)
  if (!page) notFound()

  // Der Server filtert die Kapitelleiste nur für einen Deep-Link `?q=`. Beim Tippen filtert der Browser. Ohne Skript gibt es keinen Rückfall,
  // weil die Seite streamt (`loading.tsx`).
  const hits: string[] = []
  if (query.trim() !== '') {
    for (const meta of pages) {
      const body = await readPage(index, meta.id, 'public', viewer, contacts)
      if (body && matches({ title: meta.title, text: plainText(body.markdown) }, query)) hits.push(meta.id)
    }
  }

  const assetUrl = (file: string) => `/api/help/asset/${encodeURIComponent(page.meta.id)}/${file.split('/').map(encodeURIComponent).join('/')}`
  const links = chapterLinks(pages, page.meta.file, '/help')
  const faq = page.meta.kind === 'faq' ? splitFaq(page.markdown) : []
  const intro = page.meta.kind === 'faq' ? faqIntro(page.markdown) : page.markdown

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <TickerBar page="home" />
      <Header
        siteName={settings.siteName}
        refresh={autoRefreshProps(settings, resolveDateTimeConfig(settings))}
        logoLightUrl={getMediaUrl(settings.logoLight)}
        logoDarkUrl={getMediaUrl(settings.logoDark)}
        subtitle={t('help.metaTitle')}
      />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        <HelpLayout
          pages={pages.map((meta) => ({ id: meta.id, title: meta.title, href: `/help/${meta.id}` }))}
          currentId={page.meta.id}
          title={page.meta.title}
          html={renderMarkdownParts(intro, { assetUrl, links })}
          legend={<HelpLegend t={t} />}
          faq={faq.map((item) => ({ question: item.question, html: renderMarkdown(item.answerMd, { assetUrl, links, anchors: false }) }))}
          searchUrl="/api/help/search-index?audience=public"
          query={query}
          hits={hits}
          action={`/help/${page.meta.id}`}
          labels={{ chapters: t('help.chapters'), search: t('help.search'), searchButton: t('help.searchButton'), noHits: t('help.noHits') }}
        />
      </main>
      <Footer footerText={settings.footerText} timezone={settings.timezone} />
    </div>
  )
}
