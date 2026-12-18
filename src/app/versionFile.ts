export function versionFileContent(
  build: string,
  notes: unknown
): { build: string; notes?: Record<string, string> } {
  const kept =
    typeof notes === 'object' && notes !== null && !Array.isArray(notes)
      ? Object.entries(notes).filter(
          (entry): entry is [string, string] =>
            typeof entry[1] === 'string' && entry[1].trim() !== ''
        )
      : []
  return kept.length === 0
    ? { build }
    : { build, notes: Object.fromEntries(kept) }
}
