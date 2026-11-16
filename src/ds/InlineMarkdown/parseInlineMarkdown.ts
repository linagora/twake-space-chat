/** A run of text with the marks it is drawn with. */
export interface InlineRun {
  text: string
  bold?: boolean
  italic?: boolean
  strike?: boolean
  underline?: boolean
  code?: boolean
}

// The marks of chat Markdown, as adapters/matrix/markdown.ts reads them; a
// link keeps its label only, a code block its code on one line
const TOKEN =
  /`([^`\n]+)`|\*\*(?=\S)(.+?)(?<=\S)\*\*|__(?=\S)(.+?)(?<=\S)__|~~(?=\S)(.+?)(?<=\S)~~|<u>(.+?)<\/u>|\[([^\]\n]+)\]\([^)\s]+\)|(?<![\w*])\*(?=\S)([^*]+?)(?<=\S)\*(?![\w*])|(?<!\w)_(?=\S)([^_]+?)(?<=\S)_(?!\w)/g

// A preview or a label shows a few lines: the unclosed openers of a hostile
// message scan to the end of their line, so the marks are read in the first
// characters only; the rest stays as one plain run, so no text is lost
const MAX_PARSED = 2000

type Marks = Omit<InlineRun, 'text'>

function parse(text: string, marks: Marks): InlineRun[] {
  const runs: InlineRun[] = []
  let at = 0
  for (const match of text.matchAll(TOKEN)) {
    const index = match.index
    if (index > at) runs.push({ text: text.slice(at, index), ...marks })
    const [, code, bold, bold2, strike, underline, link, italic, italic2] =
      match
    if (code !== undefined) runs.push({ text: code, ...marks, code: true })
    else if (bold !== undefined || bold2 !== undefined)
      runs.push(...parse(bold ?? bold2 ?? '', { ...marks, bold: true }))
    else if (strike !== undefined)
      runs.push(...parse(strike, { ...marks, strike: true }))
    else if (underline !== undefined)
      runs.push(...parse(underline, { ...marks, underline: true }))
    else if (link !== undefined) runs.push(...parse(link, marks))
    else
      runs.push(...parse(italic ?? italic2 ?? '', { ...marks, italic: true }))
    at = index + match[0].length
  }
  if (at < text.length) runs.push({ text: text.slice(at), ...marks })
  return runs
}

/**
 * The Markdown of a message for its preview: its marks as runs, its lines
 * kept (the preview shows its first ones, as the conversation does), the
 * fences, quote signs and list bullets taken off, blank lines dropped. Past
 * MAX_PARSED characters the text is appended as is, with no marks.
 */
export function parseInlineMarkdown(text: string): InlineRun[] {
  // cut before the whitespace that ends the head, which the trim would eat
  const cut = text.slice(0, MAX_PARSED).trimEnd().length
  const lines = text
    .slice(0, cut)
    .split('\n')
    .filter(row => !row.startsWith('```'))
    .map(row =>
      row
        .replace(/^(> ?|[-*] +|\d+[.)] +|#{1,6} +)/, '')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(row => row !== '')
  const runs = parse(lines.join('\n'), {})
  if (text.length > MAX_PARSED) runs.push({ text: text.slice(cut) })
  return runs
}

/** The first line of a preview that is no code fence (« ``` » opens a block). */
export function firstPreviewLine(text: string): string {
  return text.split('\n').find(row => !row.startsWith('```')) ?? ''
}

/** The text of a message without its Markdown signs, its lines kept. */
export function toPlainText(text: string): string {
  return parseInlineMarkdown(text)
    .map(run => run.text)
    .join('')
}
