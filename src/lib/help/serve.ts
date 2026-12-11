import { readFile } from 'node:fs/promises'
import { assetContentType, assetHeaders } from './asset'
import { resolvePageAsset, type HelpIndex, type Viewer } from './store'

/**
 * Bild einer Hilfeseite samt Antwortkopf, oder `null`. `null` steht für jeden Grund gleich: unbekannte Seite, fehlendes Recht,
 * nicht eingebundenes Bild, fehlende Datei, fremde Endung. Die Route antwortet dann 404 und verrät nichts über die Seiten.
 */
export async function loadAsset(
  index: HelpIndex,
  id: string,
  relative: string,
  viewer: Viewer,
): Promise<{ body: Uint8Array<ArrayBuffer>; headers: Record<string, string> } | null> {
  const type = assetContentType(relative)
  if (!type) return null
  const asset = await resolvePageAsset(index, id, relative, viewer)
  if (!asset) return null
  try {
    return { body: new Uint8Array(await readFile(asset.path)), headers: assetHeaders(type, asset.audience) }
  } catch {
    return null
  }
}
