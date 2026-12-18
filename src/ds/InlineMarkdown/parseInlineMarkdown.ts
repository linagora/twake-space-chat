export interface InlineRun {
  text: string
  bold?: boolean
  italic?: boolean
  strike?: boolean
  underline?: boolean
  code?: boolean
}

const TOKEN =
  /`([^`\n]+)`|\*\*(?=\S)(.+?)(?<=\S)\*\*|__(?=\S)(.+?)(?<=\S)__|~~(?=\S)(.+?)(?<=\S)~~|<u>(.+?)<\/u>|\[([^\]\n]+)\]\([^)\s]+\)|(?<![\w*])\*(?=\S)([^*]+?)(?<=\S)\*(?![\w*])|(?<!\w)_(?=\S)([^_]+?)(?<=\S)_(?!\w)/g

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

export function parseInlineMarkdown(text: string): InlineRun[] {
  const cut = text.slice(0, MAX_PARSED).trimEnd().length
  const lines = text
    .slice(0, cut)
    .split('\n')
    .filter(row => !row.startsWith('```'))
    .map(row =>
      row
        .replace(/^(> ?|#{1,6} +|[ \t]*(?:[-*]|\d+[.)]) +)/, '')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(row => row !== '')
  const runs = parse(lines.join('\n'), {})
  if (text.length > MAX_PARSED) runs.push({ text: text.slice(cut) })
  return runs
}

export function firstPreviewLine(text: string): string {
  return text.split('\n').find(row => !row.startsWith('```')) ?? ''
}

export function toPlainText(text: string): string {
  return parseInlineMarkdown(text)
    .map(run => run.text)
    .join('')
}
