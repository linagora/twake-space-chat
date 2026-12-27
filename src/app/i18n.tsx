import { useEffect, useState, type ReactElement, type ReactNode } from 'react'

import { I18n } from 'twake-i18n'

import en from '@/locales/en.json'

import { type SupportedLanguage } from './languages'
import { isTeamsTab } from './teamsTab'

type Dictionary = typeof en

interface Words {
  readonly [key: string]: string | Words
}

const LOADERS: Record<
  Exclude<SupportedLanguage, 'en'>,
  () => Promise<{ default: Dictionary }>
> = {
  fr: () => import('@/locales/fr.json'),
  de: () => import('@/locales/de.json'),
  es: () => import('@/locales/es.json'),
  it: () => import('@/locales/it.json'),
  ru: () => import('@/locales/ru.json'),
  vi: () => import('@/locales/vi.json')
}

const loaded: Partial<Record<SupportedLanguage, Dictionary>> = { en }

function reword(words: Words, others: Words): Words {
  const reworded: Record<string, string | Words> = { ...words }
  for (const [key, other] of Object.entries(others)) {
    const known = words[key]
    reworded[key] =
      typeof known === 'object' && typeof other === 'object'
        ? reword(known, other)
        : other
  }
  return reworded
}

// The Teams Store refuses the names of the functions of Teams for ours, and a
// button that leaves Teams without a word of it
function wordsOf(code: SupportedLanguage): Words {
  const words = loaded[code] ?? en
  return isTeamsTab() ? reword(words, words.inTeams) : words
}

export function I18nProvider({
  lang,
  children
}: {
  lang: SupportedLanguage
  children: ReactNode
}): ReactElement | null {
  const [shown, setShown] = useState<SupportedLanguage | null>(
    loaded[lang] ? lang : null
  )
  useEffect(() => {
    if (loaded[lang] || lang === 'en') {
      setShown(lang)
      return
    }
    let isCurrent = true
    const load = async (): Promise<void> => {
      try {
        loaded[lang] = (await LOADERS[lang]()).default
        if (isCurrent) setShown(lang)
      } catch {
        if (isCurrent) setShown(current => current ?? 'en')
      }
    }
    void load()
    return () => {
      isCurrent = false
    }
  }, [lang])
  if (shown === null) return null
  return (
    <I18n
      lang={shown}
      defaultLang="en"
      dictRequire={wordsOf}
      polyglot={null}
      context={null}
    >
      {children}
    </I18n>
  )
}
