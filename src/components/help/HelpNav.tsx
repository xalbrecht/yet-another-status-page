'use client'

import { useRef, useState } from 'react'
import { matches, type SearchEntry } from '@/lib/help/search'

export type HelpNavPage = { id: string; title: string; href: string }
export type HelpNavLabels = { chapters: string; search: string; searchButton: string; noHits: string }

type Props = {
  pages: HelpNavPage[]
  currentId: string
  /** Abruf der Suchliste (rechtegefiltert vom Server), erst beim ersten Fokus im Suchfeld. */
  searchUrl: string
  /** Anfrage und Treffer, die der Server ohne Skript schon bestimmt hat (`?q=`). */
  initialQuery: string
  initialHits: string[]
  action: string
  labels: HelpNavLabels
}

/**
 * Kapitelleiste mit Suche (Issue #366). Ohne Skript ist die Suche ein Formular (`?q=`), der Server filtert. Mit Skript holt der Browser
 * beim ersten Fokus die Suchliste und filtert beim Tippen sofort. Die Liste enthält nur Seiten, die das Konto sehen darf.
 */
export function HelpNav({ pages, currentId, searchUrl, initialQuery, initialHits, action, labels }: Props) {
  const [query, setQuery] = useState(initialQuery)
  const [entries, setEntries] = useState<SearchEntry[] | null>(null)
  const loading = useRef(false)

  const load = () => {
    if (entries || loading.current) return
    loading.current = true
    fetch(searchUrl, { credentials: 'same-origin' })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { entries?: SearchEntry[] } | null) => setEntries(body?.entries ?? null))
      .catch(() => setEntries(null))
      .finally(() => {
        loading.current = false
      })
  }

  const visible = pages.filter((page) => {
    if (query.trim() === '') return true
    const entry = entries?.find((candidate) => candidate.id === page.id)
    if (entry) return matches(entry, query)
    if (query === initialQuery) return initialHits.includes(page.id)
    return matches({ title: page.title, text: '' }, query)
  })

  return (
    <nav className="help-nav" aria-label={labels.chapters}>
      <form action={action} method="get" role="search" onSubmit={(event) => entries && event.preventDefault()}>
        <label htmlFor="help-search" className="help-label">{labels.search}</label>
        <input
          id="help-search"
          name="q"
          type="search"
          autoComplete="off"
          className="help-input"
          value={query}
          onFocus={load}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button type="submit" className="help-sr-only">{labels.searchButton}</button>
      </form>
      <ul className="help-chapters">
        {visible.map((page) => (
          <li key={page.id}>
            <a href={page.href} className="help-chapter" aria-current={page.id === currentId ? 'page' : undefined}>
              {page.title}
            </a>
          </li>
        ))}
      </ul>
      {visible.length === 0 ? <p className="help-muted" role="status">{labels.noHits}</p> : null}
    </nav>
  )
}
