import { useId, useState, type ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography
} from '@linagora/twake-mui'

import { unionSteps, type PersonalizeStep } from '@/domain/personalizedSteps'
import { DialogTitleBar } from '@/ds/DialogTitleBar/DialogTitleBar'
import { Stack } from '@/ds/Stack/Stack'

import { PersonalizeStepBody } from './PersonalizeStepBody'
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
  const titleId = useId()
  const [steps] = useState(initialSteps)
  const [isOpen, setIsOpen] = useState(true)
  const [index, setIndex] = useState(0)
  const id = steps[index]
  if (!isOpen || !id) return null

  const leave = (): void => {
    if (id === 'composer-choice-2') composer.save()
  }

  const close = (): void => {
    leave()
    const all = unionSteps(seen, steps)
    onSeen(all)
    void app.notifications.savePersonalizedSteps(all)
    setIsOpen(false)
    app.tracking.trackUiAction({
      name: 'personalize_dialog_closed',
      action: 'done',
      input: 'pointer'
    })
  }

  return (
    <Dialog
      open
      size="large"
      aria-labelledby={titleId}
      data-testid="personalize-dialog"
    >
      <DialogTitleBar>
        <DialogTitle id={titleId}>{t('personalize.title')}</DialogTitle>
      </DialogTitleBar>
      <DialogContent>
        <Stack gap={1}>
          <Typography
            variant="body2"
            color="text.secondary"
            data-testid="personalize-step"
          >
            {t('personalize.step', {
              current: index + 1,
              total: steps.length
            })}
          </Typography>
          <PersonalizeStepBody id={id} composer={composer} />
        </Stack>
      </DialogContent>
      <DialogActions>
        {index > 0 && (
          <Button
            data-testid="personalize-back"
            onClick={() => {
              setIndex(index - 1)
            }}
          >
            {t('personalize.back')}
          </Button>
        )}
        {index < steps.length - 1 ? (
          <Button
            variant="contained"
            data-testid="personalize-next"
            onClick={() => {
              leave()
              setIndex(index + 1)
            }}
          >
            {t('personalize.next')}
          </Button>
        ) : (
          <Button
            variant="contained"
            data-testid="personalize-done"
            onClick={close}
          >
            {t('personalize.done')}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  )
}
