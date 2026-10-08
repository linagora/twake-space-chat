import { tileWidth } from './CallStage'

describe('tileWidth', () => {
  it('keeps one row while the height allows it', () => {
    // Four tiles in a wide, high box: the width limits them, one row
    expect(tileWidth(4, 2000, 300, 0)).toBe(500)
  })

  it('wraps on two rows when that gives larger tiles', () => {
    // 1600×900: one row gives 400 px, two rows of two give 800 px
    expect(tileWidth(4, 1600, 900, 0)).toBe(800)
  })

  it('counts the gaps between the tiles', () => {
    expect(tileWidth(2, 1008, 300, 8)).toBe(500)
  })

  it('gives nothing in an empty box', () => {
    expect(tileWidth(3, 0, 0)).toBe(0)
  })
})
