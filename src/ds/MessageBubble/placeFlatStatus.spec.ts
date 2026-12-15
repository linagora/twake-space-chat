// « All on the left » (Clément, 2026-12-15): the status (send clock, read
// ticks) sits right after the last word of the text when that line has room,
// else it keeps the bottom right of the text box (null = keep that place).
import { placeFlatStatus } from './placeFlatStatus'

const base = { boxWidth: 300, statusWidth: 16, gap: 8 }

describe('placeFlatStatus', () => {
  it('puts the status after a short last line, on that line', () => {
    expect(placeFlatStatus({ ...base, lineRight: 100, lineTop: 40 })).toEqual({
      left: 108,
      top: 40
    })
  })

  it('puts it there when it fits exactly', () => {
    // 276 + 8 + 16 = 300
    expect(placeFlatStatus({ ...base, lineRight: 276, lineTop: 0 })).toEqual({
      left: 284,
      top: 0
    })
  })

  it('still fits 0.5 px over (sub-pixel rounding)', () => {
    expect(placeFlatStatus({ ...base, lineRight: 276.5, lineTop: 20 })).toEqual(
      {
        left: 284.5,
        top: 20
      }
    )
  })

  it('keeps the bottom right place when clearly over', () => {
    expect(placeFlatStatus({ ...base, lineRight: 290, lineTop: 0 })).toBeNull()
    expect(placeFlatStatus({ ...base, lineRight: 278, lineTop: 0 })).toBeNull()
  })

  it('puts the status one gap from the edge on an empty last line', () => {
    expect(placeFlatStatus({ ...base, lineRight: 0, lineTop: 0 })).toEqual({
      left: 8,
      top: 0
    })
  })

  it('keeps the default place when a measure failed', () => {
    expect(placeFlatStatus({ ...base, lineRight: -1, lineTop: 0 })).toBeNull()
    expect(placeFlatStatus({ ...base, lineRight: 10, lineTop: -1 })).toBeNull()
    expect(placeFlatStatus({ ...base, lineRight: NaN, lineTop: 0 })).toBeNull()
    expect(placeFlatStatus({ ...base, lineRight: 10, lineTop: NaN })).toBeNull()
    expect(
      placeFlatStatus({ ...base, boxWidth: NaN, lineRight: 10, lineTop: 0 })
    ).toBeNull()
    expect(
      placeFlatStatus({ ...base, boxWidth: -5, lineRight: 0, lineTop: 0 })
    ).toBeNull()
  })
})
