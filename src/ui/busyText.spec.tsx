/** @jest-environment jsdom */
// « In a meeting until 15:00 », « En réunion jusqu'à 15:00 »: the words of
// the busy line, the time in the language of the reader.
import { renderHook, waitFor } from '@testing-library/react'
import { type ReactNode } from 'react'

import { I18nProvider } from '@/app/i18n'
import { type SupportedLanguage } from '@/app/languages'

import { describeBusy } from './useStatus'
import { type Translate, useI18n } from './useI18n'

const UNTIL = Date.UTC(2026, 11, 10, 15, 0)

async function translatorOf(
  lang: SupportedLanguage
): Promise<{ t: Translate; lang: string }> {
  const wrapper = ({ children }: { children: ReactNode }): ReactNode => (
    <I18nProvider lang={lang}>{children}</I18nProvider>
  )
  const { result } = renderHook(() => useI18n(), { wrapper })
  await waitFor(() => {
    expect(result.current.lang).toBe(lang)
  })
  return result.current
}

describe('describeBusy', () => {
  it('says in French when the meeting ends, at 24 hours', async () => {
    const { t, lang } = await translatorOf('fr')

    expect(describeBusy(UNTIL, t, lang)).toMatch(
      /^En réunion jusqu['’]à 15:00$/
    )
  })

  it('says in English when the meeting ends, as an English reader writes a time', async () => {
    const { t, lang } = await translatorOf('en')

    expect(describeBusy(UNTIL, t, lang)).toMatch(
      /^In a meeting until (03:00\s?PM|15:00)$/
    )
  })

  it('says nothing for a person who is free', async () => {
    const { t, lang } = await translatorOf('en')

    expect(describeBusy(null, t, lang)).toBeNull()
  })
})
