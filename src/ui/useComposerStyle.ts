import { useQuery } from '@tanstack/react-query'

import { type ComposerStyle } from '@/domain/composerStyle'

import { useChatApp } from './chatAppContext'
import { composerStyleQuery } from './queries'

/**
 * The composer the user chose, `new` until the account data says otherwise
 * (D999). Read with the same TanStack Query as the settings, so a choice
 * made there, or on another device, reaches every composer at once.
 *
 * Used by: ConversationComposer, CannotPost, ComposerStyleSetting.
 */
export function useComposerStyle(): ComposerStyle {
  const { app, accountKey } = useChatApp()
  const { data = 'new' } = useQuery(composerStyleQuery(app, accountKey))
  return data
}
