import { fitPreview, formatDuration } from './format'

describe('formatDuration', () => {
  it('writes minutes and seconds, hours only past one', () => {
    expect(formatDuration(5_000)).toBe('0:05')
    expect(formatDuration(65_400)).toBe('1:05')
    expect(formatDuration(3_725_000)).toBe('1:02:05')
    expect(formatDuration(-1)).toBe('0:00')
  })
})

describe('fitPreview', () => {
  it('shrinks a large image to the box, keeping its proportions', () => {
    expect(fitPreview({ width: 1600, height: 900 }, 320)).toEqual({
      width: 320,
      height: 180
    })
  })

  it('never enlarges a small image', () => {
    expect(fitPreview({ width: 100, height: 50 }, 320)).toEqual({
      width: 100,
      height: 50
    })
  })

  it('keeps a very thin image wide enough to see, cropped', () => {
    expect(fitPreview({ width: 40, height: 2000 }, 320)).toEqual({
      width: 40,
      height: 320
    })
    expect(fitPreview({ width: 200, height: 4000 }, 320)).toEqual({
      width: 80,
      height: 320
    })
  })

  it('uses a square without dimensions', () => {
    expect(fitPreview(null, 320)).toEqual({ width: 320, height: 320 })
  })
})
