export function findMentionQuery(
  text: string,
  caret: number
): { start: number; query: string } | null {
  const match = /(?:^|\s)@(@?[^\s@]*)$/.exec(text.slice(0, caret))
  if (!match) return null
  const query = match[1] ?? ''
  return { start: caret - query.length - 1, query }
}
