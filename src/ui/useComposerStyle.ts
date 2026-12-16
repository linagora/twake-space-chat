import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'

import { COMPOSER_STYLES, type ComposerStyle } from '@/domain/composerStyle'

import { useChatApp } from './chatAppContext'
import { composerStyleQuery } from './queries'

// One hint per account of this device
const storageKey = (accountKey: string): string =>
  `twake-chat.composer-style:${accountKey}`

/** The style last seen on this device, `new` when none or storage blocked. */
function readRemembered(accountKey: string): ComposerStyle {
  try {
    const stored = localStorage.getItem(storageKey(accountKey))
    return COMPOSER_STYLES.find(name => name === stored) ?? 'new'
  } catch {
    return 'new'
  }
}

/**
 * The composer the user chose (D681). Read with the same TanStack Query as the
 * settings, so a choice made there, or on another device, reaches every
 * composer at once. The account data stays the source of truth; until it
 * answers (first sync) the last style seen on this device, kept in
 * localStorage per account, is shown as a placeholder, so a user of the
 * compact composer never sees the modern one flash. `new` when nothing is kept.
 * An effect writes the style back whenever the query data changes.
 *
 * Used by: ConversationComposer, DisabledComposer, ComposerStyleSetting.
 */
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
