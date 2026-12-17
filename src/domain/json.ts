export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function readText(
  source: Record<string, unknown>,
  key: string
): string | null {
  const value = source[key]
  return typeof value === 'string' && value !== '' ? value : null
}

export function readTexts(
  source: Record<string, unknown>,
  key: string
): string[] {
  const value = source[key]
  return Array.isArray(value)
    ? value.filter(
        (item): item is string => typeof item === 'string' && item !== ''
      )
    : []
}

export function readBoolean(
  source: Record<string, unknown>,
  key: string,
  fallback: boolean
): boolean {
  const value = source[key]
  return typeof value === 'boolean' ? value : fallback
}
