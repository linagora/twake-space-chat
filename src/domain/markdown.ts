/**
 * The Markdown people type in chats, turned into the HTML of Matrix
 * (`org.matrix.custom.html`): **bold**, *italic* or _italic_, ~~struck~~,
 * <u>underlined</u> (what the toolbar of the composer writes),
 * `code`, fenced code blocks (on their own lines, or Slack style, closed by
 * a line that ends with the fence: ```code```), [links](https://…), > quotes, lists
 * and # headings (one to six, each line its own).
 * The text is escaped first: nothing typed becomes a tag of its own.
 *
 * ponytail: a subset, line by line; lists nest by indentation, quotes and
 * tables do not; CommonMark through a library if users write more than chat
 * Markdown
 */

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, char => HTML_ESCAPES[char] ?? char)
}

const isFence = (line: string): boolean => line.startsWith('```')

/** Inline marks of one escaped line; code spans are left as they are. */
function inline(escaped: string): string {
  const codes: string[] = []
  const held = escaped.replace(/`([^`\n]+)`/g, (_match, code: string) => {
    codes.push(`<code>${code}</code>`)
    return `\uE000${String(codes.length - 1)}\uE000`
  })
  return (
    held
      // Only web and mail links: no `javascript:`
      .replace(
        /\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)/g,
        '<a href="$2">$1</a>'
      )
      .replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, '<strong>$1</strong>')
      .replace(/~~(?=\S)(.+?)(?<=\S)~~/g, '<del>$1</del>')
      .replace(/&lt;u&gt;(?=\S)(.+?)(?<=\S)&lt;\/u&gt;/g, '<u>$1</u>')
      .replace(/(^|[^*\w])\*(?=\S)(.+?)(?<=\S)\*(?![*\w])/g, '$1<em>$2</em>')
      // Not inside words: snake_case stays as typed, nor after a backslash:
      // the arm of ¯\_(ツ)_/¯
      .replace(/(^|[^\w\\])_(?=\S)(.+?)(?<=\S)_(?!\w)/g, '$1<em>$2</em>')
      .replace(/\uE000(\d+)\uE000/g, (_match, index: string) => {
        return codes[Number(index)] ?? ''
      })
  )
}

interface Block {
  kind: 'quote' | 'list' | 'heading' | 'text'
  lines: string[]
}

const QUOTE = /^&gt; ?/
// An item: its indentation, its marker, its text
const ITEM = /^([ \t]*)([-*]|\d+[.)]) +(.*)$/
// Nested from this many columns more than the item above (a tab is 4)
const NEST_AT = 2
const MAX_DEPTH = 100
const HEADING = /^#{1,6} +(?=\S)/

function kindOf(escapedLine: string, last?: Block): Block['kind'] {
  if (QUOTE.test(escapedLine)) return 'quote'
  if (ITEM.test(escapedLine)) return 'list'
  if (HEADING.test(escapedLine)) return 'heading'
  // An indented line after an item goes on with it
  if (last?.kind === 'list' && /^[ \t]+\S/.test(escapedLine)) return 'list'
  return 'text'
}

const columns = (indent: string): number =>
  indent.length + 3 * (indent.split('\t').length - 1)

interface Level {
  indent: number
  tag: 'ul' | 'ol'
}

/** The opening tag of a list: ` start="5"` when numbered from 5, as CommonMark. */
function openTag(marker: string): string {
  if (/^[-*]/.test(marker)) return '<ul>'
  const start = parseInt(marker, 10)
  return start === 1 ? '<ol>' : `<ol start="${String(start)}">`
}

/** The tags that put an item of `indent` in the open levels, `open` updated. */
function placeItem(open: Level[], indent: number, marker: string): string {
  const tag = /^[-*]/.test(marker) ? 'ul' : 'ol'
  const top = open.at(-1)
  if (!top || (indent >= top.indent + NEST_AT && open.length < MAX_DEPTH)) {
    open.push({ indent, tag })
    return openTag(marker)
  }
  let html = ''
  let level = top
  while (open.length > 1 && level.indent > indent) {
    html += `</li></${level.tag}>`
    open.pop()
    level = open.at(-1) ?? level
  }
  html += '</li>'
  if (level.tag !== tag) {
    html += `</${level.tag}>${openTag(marker)}`
    level.tag = tag
  }
  return html
}

/** The lines of a list block as nested lists, by indentation. */
function renderList(lines: string[]): string {
  const open: Level[] = []
  let html = ''
  for (const line of lines) {
    const item = ITEM.exec(line)
    if (!item) {
      html += `<br>${inline(line.trim())}`
      continue
    }
    html += placeItem(open, columns(item[1] ?? ''), item[2] ?? '-')
    html += `<li>${inline(item[3] ?? '')}`
  }
  return html + open.reduceRight((end, { tag }) => `${end}</li></${tag}>`, '')
}

function renderBlock(block: Block): string {
  switch (block.kind) {
    case 'quote':
      return `<blockquote>${block.lines
        .map(line => inline(line.replace(QUOTE, '')))
        .join('<br>')}</blockquote>`
    case 'list':
      return renderList(block.lines)
    case 'heading':
      return block.lines
        .map(line => {
          // As many # as come before the first space
          const level = String(line.indexOf(' '))
          return `<h${level}>${inline(line.replace(HEADING, ''))}</h${level}>`
        })
        .join('')
    case 'text':
      return block.lines.map(inline).join('<br>')
  }
}

/**
 * The fence opened at `start`: closed on its own line (```code```), else by
 * a later line that starts with one, else Slack style by the first later line
 * that ends with one, when text follows the opening fence.
 */
function findFence(
  lines: string[],
  start: number
): { code: string; end: number } | null {
  const rest = (lines[start] ?? '').slice(3)
  if (rest.length > 3 && rest.endsWith('```')) {
    return { code: rest.slice(0, -3), end: start }
  }
  const end = lines.findIndex((other, at) => at > start && isFence(other))
  if (end !== -1) return { code: lines.slice(start + 1, end).join('\n'), end }
  if (rest === '') return null
  const body = lines.slice(start + 1)
  const last = body.findIndex(other => other.endsWith('```'))
  if (last === -1) return null
  body[last] = (body[last] ?? '').slice(0, -3)
  return {
    code: [rest, ...body.slice(0, last + 1)].join('\n'),
    end: start + 1 + last
  }
}

/** The HTML of the text, or null when it holds no Markdown at all. */
export function markdownToHtml(text: string): string | null {
  const parts: string[] = []
  const lines = text.split('\n')
  let blocks: Block[] = []
  const flush = (): void => {
    // Quotes, lists and headings are blocks: no line break between them and
    // the text
    parts.push(blocks.map(renderBlock).join(''))
    blocks = []
  }
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? ''
    if (isFence(line)) {
      const fenced = findFence(lines, index)
      // An unclosed fence is plain text
      if (fenced) {
        flush()
        parts.push(`<pre><code>${escapeHtml(fenced.code)}</code></pre>`)
        index = fenced.end
        continue
      }
    }
    const escaped = escapeHtml(line)
    const last = blocks.at(-1)
    const kind = kindOf(escaped, last)
    if (last?.kind === kind) last.lines.push(escaped)
    else blocks.push({ kind, lines: [escaped] })
  }
  flush()
  const html = parts.filter(part => part !== '').join('')
  return html === escapeHtml(text).replace(/\n/g, '<br>') ? null : html
}
