export function rowSize(isDense: boolean): { minHeight: number; py?: number } {
  return isDense ? { minHeight: 24, py: 0.25 } : { minHeight: 32 }
}
