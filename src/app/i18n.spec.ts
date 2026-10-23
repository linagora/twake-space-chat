import de from '@/locales/de.json'
import en from '@/locales/en.json'
import es from '@/locales/es.json'
import fr from '@/locales/fr.json'
import itLocale from '@/locales/it.json'
import ru from '@/locales/ru.json'
import vi from '@/locales/vi.json'

import { findPreferredLanguage } from './languages'

const keysOf = (value: unknown, prefix = ''): string[] =>
  typeof value === 'object' && value !== null
    ? Object.entries(value).flatMap(([key, inner]) =>
        keysOf(inner, `${prefix}${key}.`)
      )
    : [prefix]

describe('locales', () => {
  it('have the same keys in the seven languages (twake-react-app section 6)', () => {
    const reference = keysOf(en).sort()

    for (const dictionary of [fr, de, es, itLocale, ru, vi]) {
      expect(keysOf(dictionary).sort()).toEqual(reference)
    }
  })

  it('quote with the marks of their language, French guillemets only where they belong (QA audit)', () => {
    for (const dictionary of [en, de, vi]) {
      expect(JSON.stringify(dictionary)).not.toMatch(/[«»]/)
    }
  })

  it('never name Spotchat in the help of a public switch (QA audit UX-4b)', () => {
    for (const dictionary of [en, fr, de, es, itLocale, ru, vi]) {
      expect(dictionary.create.public).not.toMatch(/Spotchat/)
    }
  })
})

describe('findPreferredLanguage', () => {
  it('takes the language of the browser when supported, English otherwise', () => {
    expect(findPreferredLanguage('fr-FR')).toBe('fr')
    expect(findPreferredLanguage('VI')).toBe('vi')
    expect(findPreferredLanguage('ja')).toBe('en')
    expect(findPreferredLanguage(undefined)).toBe('en')
  })
})
