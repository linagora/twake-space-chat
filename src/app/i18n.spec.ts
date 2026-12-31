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

  it('reword in a tab of Teams only what the application says elsewhere', () => {
    const { inTeams, ...elsewhere } = en

    expect(keysOf(elsewhere)).toEqual(expect.arrayContaining(keysOf(inTeams)))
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

describe('locales, plurals', () => {
  const valuesOf = (value: unknown, prefix = ''): [string, string][] =>
    typeof value === 'object' && value !== null
      ? Object.entries(value).flatMap(([key, inner]) =>
          valuesOf(inner, `${prefix}${key}.`)
        )
      : [[prefix.slice(0, -1), String(value)]]

  it('give Russian its three forms (one, few, many) wherever a count changes the words', () => {
    const short = valuesOf(ru)
      .filter(([, text]) => text.includes('||||'))
      .filter(([, text]) => text.split('||||').length !== 3)
      .map(([key]) => key)

    expect(short).toEqual([])
  })

  it('never write a plural as « (s) »: the count chooses the form', () => {
    const pseudo = [en, fr, de, es, itLocale, ru, vi].flatMap(dictionary =>
      valuesOf(dictionary)
        .filter(([, text]) => /\((s|e|es|n|i|e\/i)\)/.test(text))
        .map(([key]) => key)
    )

    expect(pseudo).toEqual([])
  })

  it('translate the roles of a group into Russian', () => {
    expect(ru.permissions.admins).not.toBe(en.permissions.admins)
    expect(ru.permissions.membersOfGroup).not.toBe(
      en.permissions.membersOfGroup
    )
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
