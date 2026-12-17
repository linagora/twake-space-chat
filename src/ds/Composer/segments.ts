export interface Segment {
  kind: 'text' | 'code'
  value: string
}

const isFence = (line: string): boolean => line.startsWith('```')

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

export function openCodeBlock(
  segments: readonly Segment[],
  index: number,
  from: number,
  to: number,
  code: string,
  prefix = ''
): Segment[] {
  const value = segments[index]?.value ?? ''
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
