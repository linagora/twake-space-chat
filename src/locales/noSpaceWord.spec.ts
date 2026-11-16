import de from './de.json'
import es from './es.json'
import fr from './fr.json'
import itLocale from './it.json'
import ru from './ru.json'
import vi from './vi.json'

// UI bench 2026-11-16: the creation form read « Aucun space ». « Space » is
// the name of the product of Twake (« Déplacer vers un Space », « Move to a
// Space »): in every language it keeps its capital S, as in the sibling key
// `info.moveToSpace`, never a lower-case common noun left untranslated.

// English is out: « No space » is the wording of D-entries and of the old key
// (a common noun there, « Move to a Space » names the product).
const LOCALES = {
  fr,
  de,
  es,
  it: itLocale,
  ru,
  vi
} as const

describe('« No space » (info.noSpace) in each language', () => {
  it.each(Object.entries(LOCALES))(
    'names the product « Space » with its capital in %s',
    (_lang, dictionary) => {
      const text = dictionary.info.noSpace
      const moveTo = dictionary.info.moveToSpace

      // the same spelling of the word as « Move to a Space » of that language
      expect(moveTo).toContain('Space')
      expect(text).toContain('Space')
      expect(text).not.toMatch(/\bspaces?\b/)
    }
  )

  it('reads « Aucun Space » in French', () => {
    expect(fr.info.noSpace).toBe('Aucun Space')
  })
})
