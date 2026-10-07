import { clipPathOf } from './MailComposeFrames'

describe('clipPathOf', () => {
  it('shows nothing until Mail says what it draws', () => {
    expect(clipPathOf(null)).toBe('inset(0 0 100% 0)')
    expect(clipPathOf([])).toBe('inset(0 0 100% 0)')
  })

  it('shows the whole page while a dialog of Mail is open', () => {
    expect(clipPathOf('full')).toBe('none')
  })

  it('shows the boxes Mail draws in', () => {
    expect(
      clipPathOf([
        { x: 10, y: 20, width: 30, height: 40 },
        { x: 0, y: 0, width: 5, height: 5 }
      ])
    ).toBe("path('M10 20h30v40h-30Z M0 0h5v5h-5Z')")
  })
})
