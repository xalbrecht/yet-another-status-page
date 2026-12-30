import { applyStatusLabels } from '@/core/labels'
import { getSettings } from '@/lib/payload'
import { getTranslators } from './server'
import type { Translators } from './translators'

// Übersetzer der öffentlichen Seiten und Feeds: Texte der Sprachdatei mit den eigenen Statusnamen aus den Einstellungen.
export async function getPublicTranslators(): Promise<Translators> {
  return applyStatusLabels(getTranslators(), (await getSettings()).statusLabels)
}
