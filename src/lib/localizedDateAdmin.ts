const localizedDateField = '@/components/admin/LocalizedDateField#LocalizedDateField'

export function localizedDateAdmin(options?: {
  description?: string
  position?: 'sidebar'
  readOnly?: boolean
  hidden?: boolean
  pickerAppearance?: 'dayAndTime' | 'dayOnly'
  /** Feld mit dem Beginn: Das Ende darf nicht davor liegen, geprüft im Browser (Issue #308). */
  startField?: string
  condition?: (data: unknown, siblingData: unknown) => boolean
}) {
  const { pickerAppearance = 'dayAndTime', startField, ...rest } = options ?? {}
  return {
    ...rest,
    date: {
      pickerAppearance,
    },
    components: {
      Field: startField ? { path: localizedDateField, clientProps: { startField } } : localizedDateField,
    },
  }
}
