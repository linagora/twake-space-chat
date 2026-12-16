import { readComposerStyle } from './composerStyle'

// Modern (`new`) or Compact (need of Clément, 2026-12-16): the Classic style
// is gone, an account that still holds it reads as Modern.
describe('readComposerStyle', () => {
  it.each(['new', 'compact'])('reads « %s »', style => {
    expect(readComposerStyle({ style })).toBe(style)
  })

  it.each([
    ['the removed classic style', { style: 'classic' }],
    ['an unknown style', { style: 'slack' }],
    ['a style that is no string', { style: 3 }],
    ['no style', {}],
    ['null', null],
    ['a string', 'compact'],
    ['nothing', undefined]
  ])('reads %s as Modern', (_label, content) => {
    expect(readComposerStyle(content)).toBe('new')
  })
})
