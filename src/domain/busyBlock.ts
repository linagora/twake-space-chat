/** A time a person is busy, in epoch milliseconds: `start` in, `end` out. */
export interface BusyBlock {
  start: number
  end: number
}

/**
 * The end of the busy time that holds `now`, null when the person is free.
 * Blocks that touch or overlap count as one busy time (back to back
 * meetings); a gap, however small, ends it. A block is busy from its start
 * and free from its end.
 */
export function busyUntil(
  blocks: readonly BusyBlock[],
  now: number
): number | null {
  // `reach`: the end of the busy time found so far, `now` while none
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
