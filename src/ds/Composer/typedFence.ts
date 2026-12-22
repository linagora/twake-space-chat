function typedFence(
  previous: string,
  next: string,
  caret: number
): { start: number; end: number; tail: string } | null {
  const start = caret - (next.length - previous.length)
  const typed = next.slice(start, caret)
  if (
    typed.length > 2 ||
    !/^`+[^`\n]?$/.test(typed) ||
    next.slice(0, start) + next.slice(caret) !== previous
  )
    return null
  const tail = typed.replace(/^`+/, '')
  const end = caret - tail.length
  return next.slice(end - 3, end) === '```' && next[end - 4] !== '`'
    ? { start, end, tail }
    : null
}

export function closedFence(
  previous: string,
  next: string,
  caret: number
): { from: number; to: number; code: string; tail: string } | null {
  const fence = typedFence(previous, next, caret)
  if (!fence) return null
  const { start, end, tail } = fence
  const close = end - 3
  const lineStart = previous.lastIndexOf('\n', close) + 1
  const fences = [
    ...previous.slice(lineStart, close).matchAll(/(?<!`)```(?!`)/g)
  ]
  const open = fences.at(-1)
  if (fences.length % 2 === 0 || !open) return null
  const from = lineStart + open.index
  return { from, to: start, code: previous.slice(from + 3, close), tail }
}

export function fenceClosing(
  previous: string,
  next: string
): { code: string; after: string } | null {
  const fence = typedFence(previous, next, next.length)
  return fence
    ? {
        code: next.slice(0, fence.end - 3).replace(/\n$/, ''),
        after: fence.tail
      }
    : null
}
