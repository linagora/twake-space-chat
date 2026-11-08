/**
 * The message being written, as Slack shows it: text, and code blocks as
 * cards of their own. Underneath it stays the Markdown that is sent: a card
 * is a fenced block (```), the fences on lines of their own.
 *
 * The list always starts and ends with text, and text and code alternate:
 * text at the even places, code at the odd ones (text may be empty).
 */
export interface Segment {
  kind: 'text' | 'code'
  value: string
}

const isFence = (line: string): boolean => line.startsWith('```')

/** The segments of a Markdown text; an unclosed fence stays text. */
export function parseSegments(markdown: string): Segment[] {
  const lines = markdown.split('\n')
  const segments: Segment[] = []
  let text: string[] = []
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? ''
    const end = isFence(line)
      ? lines.findIndex((other, at) => at > index && isFence(other))
      : -1
    if (end === -1) {
      text.push(line)
      continue
    }
    segments.push({ kind: 'text', value: text.join('\n') })
    segments.push({
      kind: 'code',
      value: lines.slice(index + 1, end).join('\n')
    })
    text = []
    index = end
  }
  segments.push({ kind: 'text', value: text.join('\n') })
  return segments
}

/** The Markdown of the segments; an empty card is left out. */
export function serializeSegments(segments: readonly Segment[]): string {
  return segments
    .filter(segment => segment.value !== '' || segment.kind === 'text')
    .map(segment =>
      segment.kind === 'code'
        ? `\`\`\`\n${segment.value}\n\`\`\``
        : segment.value
    )
    .filter(part => part !== '')
    .join('\n')
}

/**
 * The text segment `index` cut at `from`–`to`: what is before stays text, the
 * part between becomes a card, what is after is text again, `prefix` (the
 * letter that committed a dead closing backtick) at its start.
 */
export function openCodeBlock(
  segments: readonly Segment[],
  index: number,
  from: number,
  to: number,
  code: string,
  prefix = ''
): Segment[] {
  const value = segments[index]?.value ?? ''
  // The line breaks around the block are the fences', not the text's; a
  // letter after the fence keeps the line break that follows it
  const before = value.slice(0, from).replace(/\n$/, '')
  const after = (prefix + value.slice(to)).replace(/^\n/, '')
  return [
    ...segments.slice(0, index),
    { kind: 'text', value: before },
    { kind: 'code', value: code },
    { kind: 'text', value: after },
    ...segments.slice(index + 1)
  ]
}

/**
 * The card `index` turned back into text, merged with the text around it.
 * Returns the segments and where the code starts in the merged text.
 */
export function closeCodeBlock(
  segments: readonly Segment[],
  index: number
): { segments: Segment[]; caret: number } {
  const before = segments[index - 1]?.value ?? ''
  const code = segments[index]?.value ?? ''
  const after = segments[index + 1]?.value ?? ''
  const parts = [before, code, after].filter(part => part !== '')
  const caret = before === '' ? 0 : before.length + (code === '' ? 0 : 1)
  return {
    segments: [
      ...segments.slice(0, index - 1),
      { kind: 'text', value: parts.join('\n') },
      ...segments.slice(index + 2)
    ],
    caret
  }
}

/**
 * The card `index` holding `code` now, and `after` at the start of the text
 * after it: what was typed past the end of the card (the letter that
 * committed the dead backtick of the « ``` » that ended it).
 *
 * Used by: Composer, on each change of a code card.
 */
export function writeCode(
  segments: readonly Segment[],
  index: number,
  code: string,
  after: string
): Segment[] {
  return segments.map((segment, at) => {
    if (at === index) return { ...segment, value: code }
    return at === index + 1
      ? { ...segment, value: after + segment.value }
      : segment
  })
}
