import { capitalisedName } from './capitalisedName'

describe('capitalisedName', () => {
  it('gives a name its capital', () => {
    expect(capitalisedName('alice')).toBe('capitalised-name')
    expect(capitalisedName('élodie martin')).toBe('capitalised-name')
  })

  it('leaves the id of a person as it is', () => {
    expect(capitalisedName('@alice:example.org')).toBeUndefined()
  })

  it('leaves the id of a room as it is', () => {
    expect(capitalisedName('!abcDEF:example.org')).toBeUndefined()
  })

  it('leaves the address of a room as it is', () => {
    expect(capitalisedName('#general:example.org')).toBeUndefined()
  })
})
