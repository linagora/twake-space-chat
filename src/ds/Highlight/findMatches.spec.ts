import { findMatches } from './findMatches'

describe('findMatches', () => {
  it('finds the typed letters in a name, whatever the case', () => {
    expect(findMatches('Quentin Dupont', 'quen')).toEqual([[0, 4]])
  })

  it('ignores accents, both ways', () => {
    expect(findMatches('Éloïse', 'elo')).toEqual([[0, 3]])
    expect(findMatches('Eloise', 'éloï')).toEqual([[0, 4]])
  })

  it('keeps an accent typed apart with its letter, whatever the form', () => {
    expect(findMatches('Zoe\u0301', 'zoé')).toEqual([[0, 4]])
    expect(findMatches('Zoe\u0301', 'zoe')).toEqual([[0, 4]])
    expect(findMatches('Zoe\u0301', 'zoe\u0301')).toEqual([[0, 4]])
    expect(findMatches('Zoé', 'zoe\u0301')).toEqual([[0, 3]])
  })

  it('counts the letters after an accent typed apart', () => {
    expect(findMatches('Zoe\u0301 Dupont', 'dup')).toEqual([[5, 8]])
    expect(findMatches('Ame\u0301lie', 'lie')).toEqual([[4, 7]])
  })

  it('keeps a lone accent as a character of its own', () => {
    expect(findMatches('\u0301ab', 'ab')).toEqual([[1, 3]])
  })

  it('finds every word, merged where they touch', () => {
    expect(findMatches('Anne-Marie Martin', 'mar ann')).toEqual([
      [0, 3],
      [5, 8],
      [11, 14]
    ])
    expect(findMatches('banana', 'an ana')).toEqual([[1, 6]])
  })

  it('merges ranges that touch or hold each other, keeping the others', () => {
    expect(findMatches('abcd', 'ab cd')).toEqual([[0, 4]])
    expect(findMatches('abc', 'abc b')).toEqual([[0, 3]])
    expect(findMatches('a b cd', 'a b c cd')).toEqual([
      [0, 1],
      [2, 3],
      [4, 6]
    ])
  })

  it('finds nothing in an empty text', () => {
    expect(findMatches('', 'a')).toEqual([])
  })

  it('finds nothing for an empty query', () => {
    expect(findMatches('Quentin', '  ')).toEqual([])
  })
})

describe('findMatches with a closing space', () => {
  it('marks a whole word only', () => {
    expect(findMatches('Anna and Ann', 'ann ')).toEqual([[9, 12]])
    expect(findMatches('Anna', 'ann')).toEqual([[0, 3]])
    expect(findMatches('Ann', 'ann ')).toEqual([[0, 3]])
    expect(findMatches('xann', 'ann ')).toEqual([])
    expect(findMatches('anna ann', 'nn ')).toEqual([])
  })
})
