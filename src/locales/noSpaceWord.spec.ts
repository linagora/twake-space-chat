import de from './de.json'
import es from './es.json'
import fr from './fr.json'
import itLocale from './it.json'
import ru from './ru.json'
import vi from './vi.json'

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

      expect(moveTo).toContain('Space')
      expect(text).toContain('Space')
      expect(text).not.toMatch(/\bspaces?\b/)
    }
  )

  it('reads « Aucun Space » in French', () => {
    expect(fr.info.noSpace).toBe('Aucun Space')
  })
})
