import { INLINE_CODE } from './MarkdownField'

/** A name the field marks as a mention, from `start` to `end` of the text. */
interface MarkedName {
  name: string
  start: number
  end: number
}

/**
 * The names of `pattern` in the Markdown, as the field marks them: outside
 * inline code, which is sent as code, never as a link.
 */
function markedNames(markdown: string, pattern: RegExp): MarkedName[] {
  const found: MarkedName[] = []
  let offset = 0
  // Inline code at the odd indexes
  for (const [index, part] of markdown.split(INLINE_CODE).entries()) {
    const isText = index % 2 === 0
    // `matchAll` ignores the `lastIndex` of the global pattern
    for (const match of isText ? part.matchAll(pattern) : []) {
      const start = offset + match.index
      found.push({ name: match[0], start, end: start + match[0].length })
    }
    offset += part.length
  }
  return found
}

/** A key of a Backspace and its modifiers, from the event. */
interface Key {
  key: string
  altKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
}

const isBackspaceAlone = (event: Key): boolean =>
  event.key === 'Backspace' &&
  // With Alt or ⌘ the browser erases a word or a line: left to it
  !(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)

/**
 * Backspace alone, the caret right after a marked name: the text without
 * the whole name, the caret where it began, and the names still marked in
 * it. Null otherwise: the key is left to the browser.
 */
export function eraseMention(
  event: Key,
  text: string,
  field: { selectionStart: number; selectionEnd: number } | null,
  pattern: RegExp | null
): { text: string; caret: number; names: ReadonlySet<string> } | null {
  if (!pattern || !field || !isBackspaceAlone(event)) return null
  const caret = field.selectionStart
  // A selection is erased as the browser does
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
