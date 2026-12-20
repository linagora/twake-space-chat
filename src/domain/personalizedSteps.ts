export const PERSONALIZE_STEPS = [
  'density',
  'order',
  'theme',
  'seen-style',
  'composer-choice-2',
  'align'
] as const
export type PersonalizeStep = (typeof PERSONALIZE_STEPS)[number]

const FIRST_RELEASE: readonly string[] = PERSONALIZE_STEPS.slice(0, 3)

function strings(list: unknown): string[] {
  return Array.isArray(list)
    ? list.filter((id): id is string => typeof id === 'string')
    : []
}

export function readSeenSteps(content: unknown): string[] {
  if (typeof content !== 'object' || content === null) return []
  return strings((content as Record<string, unknown>).seen)
}

export function parseSeenSteps(stored: string): string[] {
  if (stored === '1') return [...FIRST_RELEASE]
  try {
    return strings(JSON.parse(stored))
  } catch {
    return []
  }
}

export function unionSteps(...lists: readonly (readonly string[])[]): string[] {
  return [...new Set(lists.flat())]
}
