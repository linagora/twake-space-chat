/**
 * The steps of the first-run dialog, in the order it asks them. The ids are
 * kept for good: they are what the browser and the account remember as seen,
 * so a release that adds a step shows that step alone to whoever saw the rest.
 */
export const PERSONALIZE_STEPS = [
  'density',
  'order',
  'theme',
  'seen-style',
  'composer-choice',
  'align'
] as const
export type PersonalizeStep = (typeof PERSONALIZE_STEPS)[number]

/** What the first release asked: `'1'` in the browser meant these three. */
const FIRST_RELEASE: readonly string[] = PERSONALIZE_STEPS.slice(0, 3)

/** The ids in a list read from storage: strings only, unknown ids kept. */
function strings(list: unknown): string[] {
  return Array.isArray(list)
    ? list.filter((id): id is string => typeof id === 'string')
    : []
}

/** The steps seen, as the account data holds them: none when absent or malformed. */
export function readSeenSteps(content: unknown): string[] {
  if (typeof content !== 'object' || content === null) return []
  return strings((content as Record<string, unknown>).seen)
}

/**
 * The steps seen, as the browser holds them: `'1'` is the first release (the
 * first three), otherwise a JSON array of ids. Anything else: none.
 */
export function parseSeenSteps(stored: string): string[] {
  if (stored === '1') return [...FIRST_RELEASE]
  try {
    return strings(JSON.parse(stored))
  } catch {
    return []
  }
}

/** Every id of the lists once, the first list's order first. */
export function unionSteps(...lists: readonly (readonly string[])[]): string[] {
  return [...new Set(lists.flat())]
}
