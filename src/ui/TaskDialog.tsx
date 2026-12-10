import { useState, type ReactElement } from 'react'

import { type CreatedTask, type TaskDraft } from '@/domain/task'
import { IntentDialog } from '@/ds/IntentDialog/IntentDialog'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'
import { useIntentForm } from './useIntentForm'

/** How the form ended; `unavailable` goes on in a tab of Tasks. */
export type TaskEnd = 'created' | 'cancelled' | 'unavailable'

/**
 * « Create a task » (ToM-Private#13): the form of Twake Tasks for a new
 * task, the cozy-stack intent `CREATE com.twake.tasks`, in a dialog of Chat,
 * prefilled with `draft`.
 *
 * How it works: `useIntentForm` asks the port `TaskCreator` for the form in
 * the box of the dialog, and removes it when the dialog goes; a progress bar
 * covers the box until Tasks says its form shows. The first end reaches
 * `onClose`. Once Tasks shows its form, only its own close ends it:
 * a click beside the dialog or Escape would lose what is being written.
 * Inside Twake Space the dialog is on its overlay, as every intent (D111,
 * D158).
 *
 * Used by: useCreateTask (the menu of a message), lazily.
 */
export function TaskDialog({
  draft,
  onClose
}: {
  /** The same object while the dialog is open: a new one asks again. */
  draft: TaskDraft
  /**
   * Without an end (the panel failed to load): cancelled. `task` comes with
   * `created`.
   */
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
      // Tasks draws its own when it says so
      closeButton={{ label: t('common.close'), isShown: !isCrossHidden }}
    />
  )
}
