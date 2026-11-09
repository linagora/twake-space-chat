/** @jest-environment jsdom */
// Emil skills audit (break-ui, report E #19, #20), asked by Clément,
// 2026-11-09: a count reads as its language writes it, « 1,284 members »,
// and takes the right form of the words (one result, three forms in
// Russian), through the translations of the app (D631).
import { renderHook, waitFor } from '@testing-library/react'
import { type ReactNode } from 'react'

import { I18nProvider } from '@/app/i18n'
import { type SupportedLanguage } from '@/app/languages'

import { type Translate, useI18n } from './useI18n'

async function translatorOf(lang: SupportedLanguage): Promise<Translate> {
  const wrapper = ({ children }: { children: ReactNode }): ReactNode => (
    <I18nProvider lang={lang}>{children}</I18nProvider>
  )
  const { result } = renderHook(() => useI18n(), { wrapper })
  // A language other than English comes in a chunk of its own
  await waitFor(() => {
    expect(result.current.lang).toBe(lang)
  })
  return result.current.t
}

describe('useI18n, words without a count', () => {
  it('translates a key given alone', async () => {
    const t = await translatorOf('en')

    expect(t('common.cancel')).toBe('Cancel')
  })

  it('fills in a name, with no count to write', async () => {
    const t = await translatorOf('en')

    expect(t('rooms.options', { name: 'Design 1284' })).toBe(
      'Options of Design 1284'
    )
  })
})

describe('useI18n, counts', () => {
  it('writes a large count with the separators of English', async () => {
    const t = await translatorOf('en')

    expect(t('info.members', { smart_count: 1284 })).toBe('1,284 members')
  })

  it('writes a large count with the separators of French', async () => {
    const t = await translatorOf('fr')

    // A narrow no-break space between the thousands in French
    expect(t('info.members', { smart_count: 1284 })).toMatch(
      /^1[\u202F\u00A0]284 /
    )
  })

  it('says one result, then results', async () => {
    const t = await translatorOf('en')

    expect(t('info.searchResults', { smart_count: 1 })).toBe('1 result')
    expect(t('info.searchResults', { smart_count: 3 })).toBe('3 results')
  })

  it('gives Russian its three forms: 1, 2 and 5 people found', async () => {
    const t = await translatorOf('ru')
    // The words around the count, the count left out
    const words = (count: number): string =>
      t('create.peopleFound', { smart_count: count }).replace(/\d+/g, '#')

    expect(new Set([words(1), words(2), words(5)]).size).toBe(3)
    // 21 as 1, 22 as 2, 25 and 11 as 5: the rule of Russian
    expect(words(21)).toBe(words(1))
    expect(words(22)).toBe(words(2))
    expect(words(25)).toBe(words(5))
    expect(words(11)).toBe(words(5))
  })
})
