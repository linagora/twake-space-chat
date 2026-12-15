import { type ReactElement } from 'react'

import { Ai, Icon } from '@linagora/twake-icons'

import { IconAction } from '@/ds/IconAction/IconAction'

import { type AssistantPanel } from './useAssistantPanelOffer'
import { useI18n } from './useI18n'

/**
 * Twake Assistant in the side pane. Not the sparkle of the invitation above:
 * its own icon, pressed while the pane is open.
 */
export function AssistantPanelAction({
  panel
}: {
  panel: AssistantPanel | null
}): ReactElement | null {
  const { t } = useI18n()
  if (!panel) return null
  return (
    <IconAction
      label={t('assistantPanel.title')}
      data-testid="header-assistant-panel"
      aria-pressed={panel.isOpen}
      onClick={panel.onToggle}
    >
      <Icon icon={Ai} />
    </IconAction>
  )
}
