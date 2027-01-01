import { type ReactElement } from 'react'

import { PersonalizeDialog } from '@linagora/twake-mui'

import { type PersonalizeStep } from '@/domain/personalizedSteps'

import { usePersonalizeSteps } from './PersonalizeStepBody'
import { useChatApp } from './chatAppContext'
import { useComposerChoice } from './useComposerChoice'
import { useI18n } from './useI18n'

export function PersonalizeSteps({
  initialSteps,
  seen,
  onSeen
}: {
  initialSteps: readonly PersonalizeStep[]
  seen: readonly string[]
  onSeen: (all: readonly string[]) => void
}): ReactElement | null {
  const { t } = useI18n()
  const { app } = useChatApp()
  const composer = useComposerChoice()
  const steps = usePersonalizeSteps(initialSteps, composer, composer.save)

  return (
    <PersonalizeDialog
      title={t('personalize.title')}
      steps={steps}
      seen={seen}
      onSeen={all => {
        onSeen(all)
        void app.notifications.savePersonalizedSteps(all)
        app.tracking.trackUiAction({
          name: 'personalize_dialog_closed',
          action: 'done',
          input: 'pointer'
        })
      }}
      data-testid="personalize-dialog"
    />
  )
}
