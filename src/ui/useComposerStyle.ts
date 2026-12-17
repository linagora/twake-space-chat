import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'

import { COMPOSER_STYLES, type ComposerStyle } from '@/domain/composerStyle'

import { useChatApp } from './chatAppContext'
import { composerStyleQuery } from './queries'

const storageKey = (accountKey: string): string =>
  `twake-chat.composer-style:${accountKey}`

function readRemembered(accountKey: string): ComposerStyle {
  try {
    const stored = localStorage.getItem(storageKey(accountKey))
    return COMPOSER_STYLES.find(name => name === stored) ?? 'new'
  } catch {
    return 'new'
  }
}

export function useComposerStyle(): ComposerStyle {
  const { app, accountKey } = useChatApp()
  const { data = 'new', isPlaceholderData } = useQuery({
    ...composerStyleQuery(app, accountKey),
    placeholderData: () => readRemembered(accountKey)
  })
  useEffect(() => {
    if (isPlaceholderData) return
    try {
      localStorage.setItem(storageKey(accountKey), data)
    } catch {
      // Storage blocked: the hint is lost, the account data is not
    }
  }, [accountKey, data, isPlaceholderData])
  return data
}
