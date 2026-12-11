import './help.css'
import { HelpNav, type HelpNavLabels, type HelpNavPage } from './HelpNav'

export type HelpLayoutProps = {
  pages: HelpNavPage[]
  currentId: string
  title: string
  /** Fertig gerendertes, bereinigtes HTML (`renderMarkdown`), bei FAQ die Einleitung. */
  html: string
  faq?: Array<{ question: string; html: string }>
  /** Hinweiszeile unter der Überschrift, z. B. welches Recht die Seite verlangt. */
  note?: string
  searchUrl: string
  query: string
  /** Seiten, die der Server für `query` schon bestimmt hat (Rückfall ohne Skript). */
  hits: string[]
  /** Pfad der Hilfe, an den das Suchformular sendet (`/help`). */
  action: string
  labels: HelpNavLabels
}

/** Kapitelleiste links, Inhalt rechts. Gemeinsam für die öffentliche Hilfe und die Admin-Hilfe, die Farben setzt `help.css`. */
export function HelpLayout({ pages, currentId, title, html, faq, note, searchUrl, query, hits, action, labels }: HelpLayoutProps) {
  return (
    <div className="help-root">
      <HelpNav pages={pages} currentId={currentId} searchUrl={searchUrl} initialQuery={query} initialHits={hits} action={action} labels={labels} />
      <article className="help-article">
        <h1>{title}</h1>
        {note ? <p className="help-muted">{note}</p> : null}
        <div className="help-prose" dangerouslySetInnerHTML={{ __html: html }} />
        {faq && faq.length > 0 ? (
          <div className="help-faq">
            {faq.map((item, index) => (
              <details key={`${index}-${item.question}`} className="help-faq-item">
                <summary>{item.question}</summary>
                <div className="help-prose" dangerouslySetInnerHTML={{ __html: item.html }} />
              </details>
            ))}
          </div>
        ) : null}
      </article>
    </div>
  )
}
