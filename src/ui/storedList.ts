export function readStringList(storage: Storage, key: string): string[] {
  try {
    const stored: unknown = JSON.parse(storage.getItem(key) ?? '[]')
    return Array.isArray(stored)
      ? stored.filter((item): item is string => typeof item === 'string')
      : []
  } catch {
    return []
  }
}

export function writeStringList(
  storage: Storage,
  key: string,
  list: readonly string[]
): void {
  try {
    storage.setItem(key, JSON.stringify(list))
  } catch {
    // Not kept
  }
}
