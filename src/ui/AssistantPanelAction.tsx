import { type ReactElement } from 'react'

import { AssistantIcon } from '@/ds/AssistantIcon/AssistantIcon'
import { IconAction } from '@/ds/IconAction/IconAction'

import { type AssistantPanel } from './useAssistantPanelOffer'
import { useI18n } from './useI18n'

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
      <AssistantIcon />
    </IconAction>
  )
}
