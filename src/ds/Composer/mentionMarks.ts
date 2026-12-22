import { INLINE_CODE } from './MarkdownField'

interface MarkedName {
  name: string
  start: number
  end: number
}

function markedNames(markdown: string, pattern: RegExp): MarkedName[] {
  const found: MarkedName[] = []
  let offset = 0
  for (const [index, part] of markdown.split(INLINE_CODE).entries()) {
    const isText = index % 2 === 0
    for (const match of isText ? part.matchAll(pattern) : []) {
      const start = offset + match.index
      found.push({ name: match[0], start, end: start + match[0].length })
    }
    offset += part.length
  }
  return found
}

interface Key {
  key: string
  altKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
}

const isBackspaceAlone = (event: Key): boolean =>
  event.key === 'Backspace' &&
  !(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)

export function eraseMention(
  event: Key,
  text: string,
  field: { selectionStart: number; selectionEnd: number } | null,
  pattern: RegExp | null
): { text: string; caret: number; names: ReadonlySet<string> } | null {
  if (!pattern || !field || !isBackspaceAlone(event)) return null
  const caret = field.selectionStart
  if (field.selectionEnd !== caret) return null
  const name = markedNames(text, pattern).find(found => found.end === caret)
  if (!name) return null
  const next = text.slice(0, name.start) + text.slice(name.end)
  return {
    text: next,
    caret: name.start,
    names: new Set(markedNames(next, pattern).map(found => found.name))
  }
}
