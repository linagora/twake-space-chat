/** The text trimmed, null when it is empty: what the user can send or name. */
export function nonBlank(text: string): string | null {
  const trimmed = text.trim()
  return trimmed === '' ? null : trimmed
}

/** A status longer than this is cut: one line under a name. */
export const MAX_STATUS_LENGTH = 100

/** The status as it is kept: cut to one line, null when blank (clears it). */
export function normalizeStatus(text: string | null): string | null {
  return nonBlank((text ?? '').trim().slice(0, MAX_STATUS_LENGTH))
}
