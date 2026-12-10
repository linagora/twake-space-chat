/**
 * Row size: 24 px in Compact, the WCAG 2.2 AA target size floor. The dense
 * MenuItem keeps 4 px of padding around its 20 px line (28 px), so Compact
 * trims it to 2 px for the minHeight to hold.
 */
export function rowSize(isDense: boolean): { minHeight: number; py?: number } {
  return isDense ? { minHeight: 24, py: 0.25 } : { minHeight: 32 }
}
