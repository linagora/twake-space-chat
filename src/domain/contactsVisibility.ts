export type ContactsVisibility = 'private' | 'contacts' | 'public'

export const CONTACTS_VISIBILITIES: readonly ContactsVisibility[] = [
  'private',
  'contacts',
  'public'
]

export function parseContactsVisibility(
  value: unknown
): ContactsVisibility | null {
  return CONTACTS_VISIBILITIES.find(choice => choice === value) ?? null
}
