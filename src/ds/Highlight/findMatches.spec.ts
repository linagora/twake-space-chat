import { findMatches } from './findMatches'

describe('findMatches', () => {
  it('finds the typed letters in a name, whatever the case', () => {
    expect(findMatches('Quentin Dupont', 'quen')).toEqual([[0, 4]])
  })

  it('ignores accents, both ways', () => {
    expect(findMatches('Éloïse', 'elo')).toEqual([[0, 3]])
    expect(findMatches('Eloise', 'éloï')).toEqual([[0, 4]])
  })

  it('finds every word, merged where they touch', () => {
    expect(findMatches('Anne-Marie Martin', 'mar ann')).toEqual([
      [0, 3],
      [5, 8],
      [11, 14]
    ])
    expect(findMatches('banana', 'an ana')).toEqual([[1, 6]])
  })

  it('finds nothing for an empty query', () => {
    expect(findMatches('Quentin', '  ')).toEqual([])
  })
})

describe('findMatches with a closing space', () => {
  it('marks a whole word only', () => {
    expect(findMatches('Anna and Ann', 'ann ')).toEqual([[9, 12]])
    expect(findMatches('Anna', 'ann')).toEqual([[0, 3]])
  })
})
