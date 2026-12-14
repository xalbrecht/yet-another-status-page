import React from 'react'
import type { AdminViewServerProps } from 'payload'
import { notFound, redirect } from 'next/navigation'
import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import { HelpLayout } from '@/components/help/HelpLayout'
import { ta } from '@/lib/i18n/admin'
import { getTranslators } from '@/lib/i18n/server'
import { matrixFor } from '@/lib/rights-store'
import type { RoleUser } from '@/lib/roles'
import { matches } from '@/lib/help/search'
import { contactContext } from '@/lib/help/contacts-load'
import { chapterLinks, faqIntro, plainText, renderMarkdown, renderMarkdownParts, splitFaq } from '@/lib/help/render'
import { HelpLegend } from '@/components/help/HelpLegend'
import { loadHelpIndex, readPage, visiblePages, type Viewer } from '@/lib/help/store'
import './help-admin.scss'

/** Adresse der Hilfe im Admin-Bereich, die Seitenkennung hängt als weiterer Pfadteil an (`/admin/help/<id>`). */
const BASE = '/admin/help'

/**
 * Admin-Hilfe (Issue #367): Kapitel und FAQ für Konten mit mindestens einer Rolle. Jedes Konto sieht nur die Seiten, deren Recht es hat.
 * Eine unbekannte oder unsichtbare Kennung und ein Konto ohne sichtbare Seite ergeben dieselbe Antwort „nicht gefunden“.
 * Ohne Anmeldung leitet die Ansicht selbst zur Anmeldung um.
 */
export async function HelpAdminView({ initPageResult, params, searchParams }: AdminViewServerProps) {
  const req = initPageResult.req
  const user = req.user
  // Payload leitet bei eigenen Ansichten nicht selbst um (die Seite bliebe leer): Anmeldung mit Rückkehr zur Hilfe
  if (!user) redirect(`/admin/login?redirect=${encodeURIComponent(BASE)}`)
  const viewer: Viewer = { kind: 'user', user: user as RoleUser, matrix: await matrixFor(req) }

  const segments = (params?.segments ?? []).slice(1)
  if (segments.length > 1) notFound()
  const rawQuery = searchParams?.q
  const query = (Array.isArray(rawQuery) ? rawQuery[0] : rawQuery)?.toString().slice(0, 200) ?? ''

  const { lang, t } = getTranslators()
  const contacts = contactContext(await req.payload.findGlobal({ slug: 'settings', depth: 0 }), t)
  const index = await loadHelpIndex(lang)
  const pages = visiblePages(index, 'admin', viewer)
  if (pages.length === 0) notFound()
  const page = await readPage(index, segments[0] ?? pages[0].id, 'admin', viewer, contacts)
  if (!page) notFound()

  const hits: string[] = []
  if (query.trim() !== '') {
    for (const meta of pages) {
      const body = await readPage(index, meta.id, 'admin', viewer, contacts)
      if (body && matches({ title: meta.title, text: plainText(body.markdown) }, query)) hits.push(meta.id)
    }
  }

  const assetUrl = (file: string) => `/api/help/asset/${encodeURIComponent(page.meta.id)}/${file.split('/').map(encodeURIComponent).join('/')}`
  const links = chapterLinks(pages, page.meta.file, BASE)
  const faq = page.meta.kind === 'faq' ? splitFaq(page.markdown) : []
  const intro = page.meta.kind === 'faq' ? faqIntro(page.markdown) : page.markdown

  return (
    <DefaultTemplate
      i18n={req.i18n}
      locale={initPageResult.locale}
      params={params}
      payload={req.payload}
      permissions={initPageResult.permissions}
      searchParams={searchParams}
      user={user}
      visibleEntities={initPageResult.visibleEntities}
    >
      <Gutter>
        <div className="help-admin" data-testid="help-admin">
          <HelpLayout
            pages={pages.map((meta) => ({ id: meta.id, title: meta.title, href: `${BASE}/${meta.id}` }))}
            currentId={page.meta.id}
            title={page.meta.title}
            html={renderMarkdownParts(intro, { assetUrl, links })}
            legend={<HelpLegend t={t} />}
            faq={faq.map((item) => ({ question: item.question, html: renderMarkdown(item.answerMd, { assetUrl, links, anchors: false }) }))}
            searchUrl="/api/help/search-index?audience=admin"
            query={query}
            hits={hits}
            action={`${BASE}/${page.meta.id}`}
            labels={{ chapters: ta('Chapters'), search: ta('Search help'), searchButton: ta('Search'), noHits: ta('No chapter matches.') }}
          />
        </div>
      </Gutter>
    </DefaultTemplate>
  )
}
