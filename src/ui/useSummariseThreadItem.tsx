import { useNavigate } from 'react-router'

import { Article, Icon } from '@linagora/twake-icons'

import { type MessageToolbarMenuItem } from '@/ds/MessageToolbar/MessageToolbar'

import { useChatApp } from './chatAppContext'
import { useAssistantPanelOffer } from './useAssistantPanelOffer'
import { useI18n } from './useI18n'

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
