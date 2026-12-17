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
    ? event.metaKey || event.ctrlKey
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

export interface FormatChange {
  from: number
  to: number
  insert: string
  selection: readonly [number, number]
}

type Mark = 'bold' | 'italic' | 'underline' | 'strike' | 'code'

const MARKS: Record<Mark, readonly [string, string]> = {
  bold: ['**', '**'],
  italic: ['_', '_'],
  underline: ['<u>', '</u>'],
  strike: ['~~', '~~'],
  code: ['`', '`']
}

interface LinePrefix {
  pattern: RegExp
  isList?: boolean
  prefix: (index: number) => string
}

type LineFormat = 'quote' | 'bullet_list' | 'ordered_list'

const PREFIXES: Record<LineFormat, LinePrefix> = {
  quote: { pattern: /^()> ?/, prefix: () => '> ' },
  bullet_list: {
    pattern: /^([ \t]*)[-*] +/,
    isList: true,
    prefix: () => '- '
  },
  ordered_list: {
    pattern: /^([ \t]*)\d+[.)] +/,
    isList: true,
    prefix: index => `${String(index + 1)}. `
  }
}

const FENCE = '```'
const ITEM = /^([ \t]*)(?:[-*]|\d+[.)]) +/

function wrap(
  text: string,
  start: number,
  end: number,
  [open, close]: readonly [string, string]
): FormatChange {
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

const keepIndent = (_marker: string, indent?: string): string => indent ?? ''

function addPrefix(
  line: string,
  bare: string,
  prefix: string,
  isList?: boolean
): string {
  const item = isList ? ITEM.exec(line) : null
  return item
    ? (item[1] ?? '') + prefix + line.slice(item[0].length)
    : prefix + bare
}

function lineRange(
  text: string,
  start: number,
  end: number
): { from: number; to: number } {
  const from = start === 0 ? 0 : text.lastIndexOf('\n', start - 1) + 1
  const last = end > start && text[end - 1] === '\n' ? end - 1 : end
  const lineEnd = text.indexOf('\n', last)
  return { from, to: lineEnd === -1 ? text.length : lineEnd }
}

function prefixLines(
  text: string,
  start: number,
  end: number,
  { pattern, prefix, isList }: LinePrefix
): FormatChange {
  const { from, to } = lineRange(text, start, end)
  const lines = text.slice(from, to).split('\n')
  const isSkipped = (line: string): boolean =>
    lines.length > 1 && line.trim() === ''
  const isOn = lines.every(line => isSkipped(line) || pattern.test(line))
  let count = 0
  const insert = lines
    .map(line => {
      if (isSkipped(line)) return line
      const bare = line.replace(pattern, keepIndent)
      if (isOn) return bare
      count += 1
      return addPrefix(line, bare, prefix(count - 1), isList)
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

export interface LinkTarget {
  from: number
  to: number
  text: string
  url: string
}

export function linkTarget(
  text: string,
  start: number,
  end: number
): LinkTarget {
  for (const match of text.matchAll(/\[([^\]\n]*)\]\(([^)\s]*)\)/g)) {
    const from = match.index
    const to = from + match[0].length
    if (start >= from && end <= to) {
      return { from, to, text: match[1] ?? '', url: match[2] ?? '' }
    }
  }
  return { from: start, to: end, text: text.slice(start, end), url: '' }
}

export function normalizeUrl(input: string): string | null {
  const typed = input.trim()
  const url = /^www\./i.test(typed) ? `https://${typed}` : typed
  if (/\s|[()]/.test(url)) return null
  try {
    const { protocol, hostname } = new URL(url)
    return (protocol === 'http:' || protocol === 'https:') && hostname !== ''
      ? url
      : null
  } catch {
    return null
  }
}

export function linkChange(
  target: Pick<LinkTarget, 'from' | 'to'>,
  label: string,
  url: string
): FormatChange {
  const insert = `[${label.trim() === '' ? url : label}](${url})`
  const end = target.from + insert.length
  return { ...target, insert, selection: [end, end] }
}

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

export function applyFormat(
  text: string,
  start: number,
  end: number,
  format: Exclude<TextFormat, 'link'>
): FormatChange {
  switch (format) {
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
