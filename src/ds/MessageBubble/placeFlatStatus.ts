/**
 * Where the status (send clock, read ticks) of a flat message goes when it
 * follows the last word of the text, in px from the top left of the text box.
 *
 * How it works: the status goes one `gap` after the last word, on that line,
 * when it still fits inside the box; else `null`, and the caller keeps the
 * status at the bottom right of the box. A measure that failed (a negative or
 * NaN value) also gives `null`, so a broken measure never moves the status.
 * 1 px of slack absorbs the sub-pixel rounding of the layout.
 *
 * Used by: `useStatusAfterLastWord`.
 */
export function placeFlatStatus({
  lineRight,
  lineTop,
  boxWidth,
  statusWidth,
  gap
}: {
  lineRight: number
  lineTop: number
  boxWidth: number
  statusWidth: number
  gap: number
}): { left: number; top: number } | null {
  const isMeasured = [lineRight, lineTop, boxWidth].every(n => n >= 0)
  if (!isMeasured) return null
  if (lineRight + gap + statusWidth > boxWidth + 1) return null
  return { left: lineRight + gap, top: lineTop }
}
