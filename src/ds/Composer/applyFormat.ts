/**
 * The formats of the composer toolbar, as in Slack. The Markdown stays in
 * the text (DECISION.md D35): a format writes its syntax around the
 * selection, and takes it off when it is already there.
 */

/** A format of the toolbar (the same names as the domain, which the ds may not import). */
export type TextFormat =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'link'
  | 'ordered_list'
  | 'bullet_list'
  | 'quote'
  | 'code'
  | 'code_block'

/** A key pressed with ⌘ (Ctrl off a Mac); `code` as `KeyboardEvent.code`. */
export interface FormatShortcut {
  code: string
  shift: boolean
  alt: boolean
}

const key = (code: string, shift = false, alt = false): FormatShortcut => ({
  code,
  shift,
  alt
})

/** The buttons of the toolbar in their order; `group` separates them. */
export const FORMATS: readonly {
  format: TextFormat
  group: number
  shortcut: FormatShortcut
}[] = [
  { format: 'bold', group: 0, shortcut: key('KeyB') },
  { format: 'italic', group: 0, shortcut: key('KeyI') },
  { format: 'underline', group: 0, shortcut: key('KeyU') },
  { format: 'strike', group: 0, shortcut: key('KeyX', true) },
  { format: 'link', group: 1, shortcut: key('KeyU', true) },
  { format: 'ordered_list', group: 1, shortcut: key('Digit7', true) },
  { format: 'bullet_list', group: 1, shortcut: key('Digit8', true) },
  { format: 'quote', group: 2, shortcut: key('Digit9', true) },
  { format: 'code', group: 2, shortcut: key('KeyC', true) },
  { format: 'code_block', group: 2, shortcut: key('KeyC', true, true) }
]

/** The format of a shortcut, null for any other key. */
export function formatOfKey(
  event: {
    code: string
    metaKey: boolean
    ctrlKey: boolean
    shiftKey: boolean
    altKey: boolean
  },
  isMac: boolean
): TextFormat | null {
  const hasModifier = isMac
    ? event.metaKey && !event.ctrlKey
    : event.ctrlKey && !event.metaKey
  if (!hasModifier) return null
  return (
    FORMATS.find(
      ({ shortcut }) =>
        shortcut.code === event.code &&
        shortcut.shift === event.shiftKey &&
        shortcut.alt === event.altKey
    )?.format ?? null
  )
}

/** Replace `from`–`to` of the text by `insert`, then select `selection`. */
export interface FormatChange {
  from: number
  to: number
  insert: string
  selection: readonly [number, number]
}

type Mark = 'bold' | 'italic' | 'underline' | 'strike' | 'code'

// What markdownToHtml reads back (adapters/matrix/markdown.ts)
const MARKS: Record<Mark, readonly [string, string]> = {
  bold: ['**', '**'],
  italic: ['_', '_'],
  underline: ['<u>', '</u>'],
  strike: ['~~', '~~'],
  code: ['`', '`']
}

interface LinePrefix {
  pattern: RegExp
  prefix: (index: number) => string
}

type LineFormat = 'quote' | 'bullet_list' | 'ordered_list'

const PREFIXES: Record<LineFormat, LinePrefix> = {
  quote: { pattern: /^> ?/, prefix: () => '> ' },
  bullet_list: { pattern: /^[-*] +/, prefix: () => '- ' },
  ordered_list: {
    pattern: /^\d+[.)] +/,
    prefix: index => `${String(index + 1)}. `
  }
}

const FENCE = '```'

function wrap(
  text: string,
  start: number,
  end: number,
  [open, close]: readonly [string, string]
): FormatChange {
  // Spaces stay outside the marks: « **bold **» would not be bold
  const selected = text.slice(start, end)
  const isBlank = selected.trim() === ''
  const from = start + selected.length - selected.trimStart().length
  const to = isBlank ? from : end - selected.length + selected.trimEnd().length
  const inner = text.slice(from, to)
  if (
    from >= open.length &&
    text.slice(from - open.length, from) === open &&
    text.slice(to, to + close.length) === close
  ) {
    const at = from - open.length
    return {
      from: at,
      to: to + close.length,
      insert: inner,
      selection: [at, at + inner.length]
    }
  }
  if (
    inner.length >= open.length + close.length &&
    inner.startsWith(open) &&
    inner.endsWith(close)
  ) {
    const bare = inner.slice(open.length, inner.length - close.length)
    return { from, to, insert: bare, selection: [from, from + bare.length] }
  }
  return {
    from,
    to,
    insert: open + inner + close,
    selection: [from + open.length, to + open.length]
  }
}

function prefixLines(
  text: string,
  start: number,
  end: number,
  { pattern, prefix }: LinePrefix
): FormatChange {
  const from = start === 0 ? 0 : text.lastIndexOf('\n', start - 1) + 1
  // A selection that ends at the start of a line leaves that line alone
  const last = end > start && text[end - 1] === '\n' ? end - 1 : end
  const lineEnd = text.indexOf('\n', last)
  const to = lineEnd === -1 ? text.length : lineEnd
  const lines = text.slice(from, to).split('\n')
  // Blank lines between the selected ones stay blank
  const isSkipped = (line: string): boolean =>
    lines.length > 1 && line.trim() === ''
  const isOn = lines.every(line => isSkipped(line) || pattern.test(line))
  let count = 0
  const insert = lines
    .map(line => {
      if (isSkipped(line)) return line
      const bare = line.replace(pattern, '')
      if (isOn) return bare
      count += 1
      return prefix(count - 1) + bare
    })
    .join('\n')
  const blockEnd = from + insert.length
  return {
    from,
    to,
    insert,
    selection: start === end ? [blockEnd, blockEnd] : [from, blockEnd]
  }
}

function codeBlock(text: string, start: number, end: number): FormatChange {
  const selected = text.slice(start, end)
  const open = `${FENCE}\n`
  const close = `\n${FENCE}`
  const at = start - open.length
  if (
    at >= 0 &&
    (at === 0 || text[at - 1] === '\n') &&
    text.slice(at, start) === open &&
    text.slice(end, end + close.length) === close
  ) {
    return {
      from: at,
      to: end + close.length,
      insert: selected,
      selection: [at, at + selected.length]
    }
  }
  // The fences sit on lines of their own
  const before = start > 0 && text[start - 1] !== '\n' ? '\n' : ''
  const after = end < text.length && text[end] !== '\n' ? '\n' : ''
  const codeStart = start + before.length + open.length
  return {
    from: start,
    to: end,
    insert: before + open + selected + close + after,
    selection: [codeStart, codeStart + selected.length]
  }
}

// ponytail: a link is written, not taken off; a second press writes another
function link(text: string, start: number, end: number): FormatChange {
  const label = text.slice(start, end)
  const url = start + label.length + 3
  return {
    from: start,
    to: end,
    insert: `[${label}](url)`,
    selection: [url, url + 3]
  }
}

/**
 * A single web address pasted over a selection makes it a link, as in Slack;
 * null for any other paste, which stays a plain one.
 */
export function pasteLink(
  text: string,
  start: number,
  end: number,
  pasted: string
): FormatChange | null {
  const url = pasted.trim()
  if (start === end || !/^https?:\/\/\S+$/.test(url)) return null
  const insert = `[${text.slice(start, end)}](${url})`
  return {
    from: start,
    to: end,
    insert,
    selection: [start + insert.length, start + insert.length]
  }
}

/** What the format does to the text selected from `start` to `end`. */
export function applyFormat(
  text: string,
  start: number,
  end: number,
  format: TextFormat
): FormatChange {
  switch (format) {
    case 'link':
      return link(text, start, end)
    case 'code_block':
      return codeBlock(text, start, end)
    case 'quote':
    case 'bullet_list':
    case 'ordered_list':
      return prefixLines(text, start, end, PREFIXES[format])
    default:
      return wrap(text, start, end, MARKS[format])
  }
}
