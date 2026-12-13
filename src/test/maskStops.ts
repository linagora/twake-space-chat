/**
 * The colour stops of a `linear-gradient(...)` mask, read as a user sees
 * them: how opaque the list is at which offset. Tolerant of spacing and of
 * equivalent colour notations (`transparent`, `rgba(0, 0, 0, 0)`, `#000`,
 * `black`, `rgb(0 0 0 / 5%)`, `#0000000d`), and of lengths in px or rem.
 */
export interface MaskStop {
  /** 0 transparent, 1 opaque */
  alpha: number
  /** Offset from the top edge of the list, when measured from it */
  fromTop?: number
  /** Offset above the bottom edge of the list, when measured from it */
  fromBottom?: number
}

function splitTopLevel(text: string): string[] {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '(') depth += 1
    else if (text[i] === ')') depth -= 1
    else if (text[i] === ',' && depth === 0) {
      parts.push(text.slice(start, i).trim())
      start = i + 1
    }
  }
  parts.push(text.slice(start).trim())
  return parts
}

const length = (value: string): number =>
  value.endsWith('rem') ? parseFloat(value) * 16 : parseFloat(value)

function alphaOf(colour: string): number {
  const c = colour.trim().toLowerCase()
  if (c === 'transparent') return 0
  const fn = /^rgba?\(([^)]*)\)$/.exec(c)
  if (fn) {
    const fourth = (fn[1] ?? '').trim().split(/[\s,/]+/)[3]
    if (fourth === undefined) return 1
    return fourth.endsWith('%') ? parseFloat(fourth) / 100 : parseFloat(fourth)
  }
  const hex = /^#([\da-f]+)$/.exec(c)?.[1]
  if (hex?.length === 4) return parseInt((hex[3] ?? 'f').repeat(2), 16) / 255
  if (hex?.length === 8) return parseInt(hex.slice(6), 16) / 255
  return 1
}

/** The stops of the gradient, in order; the bare last stop sits at the end. */
export function maskStops(mask: string): MaskStop[] {
  const inner = /^linear-gradient\((.*)\)$/s.exec(mask.trim())?.[1]
  if (inner === undefined) return []
  const parts = splitTopLevel(inner).filter(part => part !== 'to bottom')
  return parts.map((part, index) => {
    const match = /^(.*?)\s+(calc\(.*\)|-?[\d.]+(?:px|rem|%)?)$/s.exec(part)
    const alpha = alphaOf(match?.[1] ?? part)
    const position = match?.[2]
    if (position === undefined)
      return index === parts.length - 1 ? { alpha, fromBottom: 0 } : { alpha }
    const end = /^calc\(\s*100%\s*-\s*([\d.]+(?:px|rem))\s*\)$/.exec(position)
    if (end?.[1]) return { alpha, fromBottom: length(end[1]) }
    if (position === '100%') return { alpha, fromBottom: 0 }
    return { alpha, fromTop: length(position) }
  })
}

/** The stops measured from the top edge, rounded to 0.01 for comparison. */
export const topStops = (mask: string): [number, number][] =>
  maskStops(mask)
    .filter(stop => stop.fromTop !== undefined)
    .map(stop => [stop.fromTop ?? 0, Math.round(stop.alpha * 100) / 100])

/** The stops measured from the bottom edge, rounded likewise. */
export const bottomStops = (mask: string): [number, number][] =>
  maskStops(mask)
    .filter(stop => stop.fromBottom !== undefined)
    .map(stop => [stop.fromBottom ?? 0, Math.round(stop.alpha * 100) / 100])

/** The fade Swann asked for under a floating header of this height. */
export const headerFade = (header: number): [number, number][] => [
  [0, 0],
  [header - 40, 0],
  [header - 24, 0.05],
  [header - 8, 0.15],
  [header + 8, 1]
]
