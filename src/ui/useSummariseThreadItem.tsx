import { useNavigate } from 'react-router'

import { Article, Icon } from '@linagora/twake-icons'

import { type MessageToolbarMenuItem } from '@/ds/MessageToolbar/MessageToolbar'

import { useChatApp } from './chatAppContext'
import { useAssistantPanelOffer } from './useAssistantPanelOffer'
import { useI18n } from './useI18n'

/**
 * The « Summarise the thread » row of the « AI » item of a message menu: opens
 * Twake Assistant beside the room on that thread alone (`?assistant=<thread>`),
 * as the same line of the thread window menu does.
 *
 * How it works: reads `useAssistantPanelOffer` (the room list through TanStack
 * Query) and returns no row where the panel is not offered or the message has
 * no thread. A click records the toggle, then navigates.
 *
 * Used by: MessageToolbarFor (the menu « … » of a message with a thread).
 *
 * @param roomId - the room of the message
 * @param threadId - the thread the message carries; undefined when it has none
 */
export function useSummariseThreadItem(
  roomId: string,
  threadId: string | undefined
): MessageToolbarMenuItem[] {
  const { t } = useI18n()
  const { app } = useChatApp()
  const navigate = useNavigate()
  const isOffered = useAssistantPanelOffer(roomId)
  if (!isOffered || threadId === undefined) return []
  return [
    {
      label: t('assistantPanel.summariseThread'),
      icon: <Icon icon={Article} size={16} />,
      'data-testid': 'message-summarise-thread',
      onClick: () => {
        app.tracking.trackUiAction({
          name: 'assistant_panel_toggled',
          roomId,
          scope: 'thread',
          isOpen: true,
          input: 'pointer'
        })
        void navigate(
          `/rooms/${encodeURIComponent(roomId)}?assistant=${encodeURIComponent(threadId)}`
        )
      }
    }
  ]
}
