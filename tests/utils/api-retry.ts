import type { APIRequestContext, APIResponse } from '@playwright/test'

const RESET = /ECONNRESET|socket hang up/

/**
 * GET mit Wiederholung bei einem Verbindungsabbruch (Issue #278).
 *
 * Der Dev-Server schließt ruhende Verbindungen nach 6 s. Wiederverwendet der Test die Verbindung in genau diesem
 * Moment (Leerlauf 6,0 s ± wenige ms), trifft die Anfrage die schon geschlossene Verbindung und scheitert mit
 * `ECONNRESET` oder `socket hang up`, ohne dass der Server sie sieht. Das Lesen verändert nichts, ein zweiter Versuch
 * öffnet eine neue Verbindung. Andere Fehler (Zeitüberschreitung, Statuscodes) werden nicht wiederholt.
 */
export async function getWithReset(request: APIRequestContext, url: string, attempts = 3): Promise<APIResponse> {
  return retryOnReset(() => request.get(url), attempts)
}

/** Führt `action` aus und wiederholt sie nur nach einem Verbindungsabbruch, höchstens `attempts`-mal. */
export async function retryOnReset<T>(action: () => Promise<T>, attempts = 3): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await action()
    } catch (error) {
      if (attempt >= attempts || !RESET.test(String((error as Error).message))) throw error
    }
  }
}

/**
 * `DELETE` mit einer Wiederholung nach einem Verbindungsabbruch (Issue #343). Löschen derselben Kennung ist wiederholbar:
 * Hat der Server den ersten Versuch doch verarbeitet, antwortet der zweite mit 404. Diese Antwort gilt dann als Erfolg
 * (Status 200), weil das Ziel erreicht ist: Das Objekt ist weg. Ohne Abbruch bleibt jede Antwort unverändert, auch ein 404.
 * Ein zweiter Abbruch wird weitergereicht.
 */
export async function deleteWithReset(action: () => Promise<APIResponse>): Promise<APIResponse> {
  try {
    return await action()
  } catch (error) {
    if (!RESET.test(String((error as Error).message))) throw error
  }
  const response = await action()
  if (response.status() !== 404) return response
  return new Proxy(response, {
    get(target, property) {
      if (property === 'status') return () => 200
      if (property === 'ok') return () => true
      if (property === 'statusText') return () => 'OK'
      const value = Reflect.get(target, property, target)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
}

/**
 * Umhüllt einen `APIRequestContext` so, dass `get` nach einem Verbindungsabbruch wiederholt wird (Issue #332) und
 * `delete` einmal (Issue #343, siehe `deleteWithReset`). `post`, `patch` und `put` bleiben unverändert: Ein Schreibzugriff
 * nach einem Abbruch könnte doppelt ankommen.
 */
export function withResetRetry(request: APIRequestContext): APIRequestContext {
  return new Proxy(request, {
    get(target, property) {
      if (property === 'delete') {
        return (url: string, options?: Parameters<APIRequestContext['delete']>[1]) => deleteWithReset(() => target.delete(url, options))
      }
      if (property === 'get') {
        return (url: string, options?: Parameters<APIRequestContext['get']>[1]) => retryOnReset(() => target.get(url, options))
      }
      const value = Reflect.get(target, property, target)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
}
