import type { CollectionConfig, GlobalConfig } from 'payload'

/** Pfad der Komponente für die Import-Map von Payload. */
export const CANCEL_BUTTON = '@/components/admin/CancelButton#CancelButton'

/** Hängt den Knopf „Abbrechen“ vor die Dokumentsteuerung der Sammlung, vorhandene Einträge bleiben. */
export function withCancelButton(collection: CollectionConfig): CollectionConfig {
  const components = collection.admin?.components
  return {
    ...collection,
    admin: {
      ...collection.admin,
      components: {
        ...components,
        edit: { ...components?.edit, beforeDocumentControls: [CANCEL_BUTTON, ...(components?.edit?.beforeDocumentControls ?? [])] },
      },
    },
  }
}

/** Dasselbe für ein Global, dort heißt der Platz `components.elements`. */
export function withCancelButtonGlobal(global: GlobalConfig): GlobalConfig {
  const components = global.admin?.components
  return {
    ...global,
    admin: {
      ...global.admin,
      components: {
        ...components,
        elements: { ...components?.elements, beforeDocumentControls: [CANCEL_BUTTON, ...(components?.elements?.beforeDocumentControls ?? [])] },
      },
    },
  }
}
