// D383: the capital of D209 goes to names only, never to a Matrix id. Emil
// skills audit (break-ui, report E #3), asked by Clément, 2026-11-09: a room
// with no name nor heroes shows its id `!abc:server`, which must read as
// it is, never `!Abc` (D631).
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
