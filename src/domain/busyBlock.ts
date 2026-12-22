export interface BusyBlock {
  start: number
  end: number
}

export function busyUntil(
  blocks: readonly BusyBlock[],
  now: number
): number | null {
  let reach = now
  let isBusy = false
  for (const { start, end } of [...blocks].sort((a, b) => a.start - b.start)) {
    if (start > reach) break
    if (end > reach) {
      reach = end
      isBusy = true
    }
  }
  return isBusy ? reach : null
}
