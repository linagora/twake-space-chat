import { busyUntil } from './busyBlock'

// D-calendar-busy: « In a meeting until 15:00 » is the end of the busy block
// that holds now, blocks that touch or overlap counting as one.
const H = 3_600_000
const NOW = Date.UTC(2026, 11, 10, 14, 0)
const at = (hours: number): number => NOW + hours * H
const block = (from: number, to: number): { start: number; end: number } => ({
  start: at(from),
  end: at(to)
})

describe('busyUntil', () => {
  it('is null for a person with no busy block', () => {
    expect(busyUntil([], NOW)).toBeNull()
  })

  it('gives the end of the block that holds now', () => {
    expect(busyUntil([block(-0.5, 1)], NOW)).toBe(at(1))
  })

  it('is busy from the very start of a block', () => {
    expect(busyUntil([block(0, 1)], NOW)).toBe(at(1))
  })

  it('is free from the very end of a block', () => {
    expect(busyUntil([block(-1, 0)], NOW)).toBeNull()
  })

  it('ignores the blocks that are over and those still to come', () => {
    expect(busyUntil([block(-3, -1), block(1, 2)], NOW)).toBeNull()
  })

  it('runs through blocks that touch: back to back meetings are one busy time', () => {
    expect(busyUntil([block(-1, 1), block(1, 2)], NOW)).toBe(at(2))
  })

  it('runs through blocks that overlap, whatever their order', () => {
    expect(busyUntil([block(0.5, 3), block(-1, 1), block(2, 2.5)], NOW)).toBe(
      at(3)
    )
  })

  it('stops at a gap, however small', () => {
    expect(busyUntil([block(-1, 1), block(1.01, 2)], NOW)).toBe(at(1))
  })

  it('keeps the long block when a short one lies inside it', () => {
    expect(busyUntil([block(-2, 4), block(0, 1)], NOW)).toBe(at(4))
  })

  it('does not take a later chain for the one that holds now', () => {
    expect(busyUntil([block(-1, 1), block(2, 3), block(3, 4)], NOW)).toBe(at(1))
  })
})
