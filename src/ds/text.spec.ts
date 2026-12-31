/** @jest-environment jsdom */
import { formatCount } from './text'

describe('formatCount', () => {
  it('writes a count as the language does', () => {
    expect(formatCount(1234, 'en')).toBe('1,234')
    expect(formatCount(1234, 'de')).toBe('1.234')
    expect(formatCount(1234, 'en')).toBe('1,234')
  })

  it('builds one formatter per language, whatever the number of rows', () => {
    const build = jest.spyOn(Intl, 'NumberFormat')

    for (let row = 0; row < 300; row += 1) formatCount(row, 'fr')

    expect(build).toHaveBeenCalledTimes(1)
    build.mockRestore()
  })
})
