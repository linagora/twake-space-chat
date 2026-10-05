import { type ReactElement, type ReactNode } from 'react'

import { I18n } from 'twake-i18n'

import de from '@/locales/de.json'
import en from '@/locales/en.json'
import es from '@/locales/es.json'
import fr from '@/locales/fr.json'
import it from '@/locales/it.json'
import ru from '@/locales/ru.json'
import vi from '@/locales/vi.json'

import { type SupportedLanguage } from './languages'

const DICTIONARIES = { en, fr, de, es, it, ru, vi }

export function I18nProvider({
  lang,
  children
}: {
  lang: SupportedLanguage
  children: ReactNode
}): ReactElement {
  return (
    <I18n
      lang={lang}
      defaultLang="en"
      dictRequire={(code: SupportedLanguage) => DICTIONARIES[code]}
      polyglot={null}
      context={null}
    >
      {children}
    </I18n>
  )
}
