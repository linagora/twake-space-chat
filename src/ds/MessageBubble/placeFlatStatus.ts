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
