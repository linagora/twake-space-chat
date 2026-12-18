import { useState, type ReactElement } from 'react'

import { type CreatedTask, type TaskDraft } from '@/domain/task'
import { IntentDialog } from '@/ds/IntentDialog/IntentDialog'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'
import { useIntentForm } from './useIntentForm'

export type TaskEnd = 'created' | 'cancelled' | 'unavailable'

export function TaskDialog({
  draft,
  onClose
}: {
  draft: TaskDraft
  onClose: (end?: TaskEnd, task?: CreatedTask) => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  const { isReady, isCrossHidden } = useIntentForm(
    app.taskCreator,
    container,
    draft,
    (creator, box, input, events) => creator.create(box, input, events),
    {
      result: task => {
        if (task) onClose('created', task)
        else onClose('cancelled')
      },
      unavailable: () => {
        onClose('unavailable')
      }
    }
  )
  return (
    <IntentDialog
      open
      name="task"
      title={t('chat.assistantTask')}
      error={null}
      onClose={() => {
        onClose('cancelled')
      }}
      onContainer={setContainer}
      isClosedByService={isReady}
      loadingLabel={isReady ? undefined : t('common.loading')}
      closeButton={{ label: t('common.close'), isShown: !isCrossHidden }}
    />
  )
}
