'use client'

import { createContext, useContext, type ReactNode } from 'react'

/** Gibt es öffentliche Hilfeseiten? Das Layout der Statusseite füllt es, die Kopfzeile zeigt den Link „Hilfe“ nur dann (Issue #366). */
const HelpAvailableContext = createContext(false)

export function HelpAvailableProvider({ available, children }: { available: boolean; children: ReactNode }) {
  return <HelpAvailableContext.Provider value={available}>{children}</HelpAvailableContext.Provider>
}

export const useHelpAvailable = (): boolean => useContext(HelpAvailableContext)
