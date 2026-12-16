import { useQuery } from '@tanstack/react-query'
import { useId, useState, type ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography
} from '@linagora/twake-mui'

import { STORAGE_KEYS } from '@/domain/extensions'
import {
  PERSONALIZE_STEPS,
  parseSeenSteps,
  unionSteps,
  type PersonalizeStep
} from '@/domain/personalizedSteps'
import { useIsPhone } from '@/ds/Composer/rowButton'
import { DialogTitleBar } from '@/ds/DialogTitleBar/DialogTitleBar'
import { Stack } from '@/ds/Stack/Stack'

import { PersonalizeStepBody } from './PersonalizeStepBody'
import { useChatApp } from './chatAppContext'
import { personalizedStepsQuery } from './queries'
import { useComposerChoice } from './useComposerChoice'
import { useI18n } from './useI18n'

/**
 * The steps this browser has seen. Nothing stored: none. Blocked storage:
 * null, the dialog is never shown, as it could not be told from a first visit.
 */
function readSeen(): string[] | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEYS.personalized)
    return stored === null ? [] : parseSeenSteps(stored)
  } catch {
    return null
  }
}

/**
 * The questions of the first-run dialog, one step at a time. `initialSteps` is what
 * is still to ask, fixed when the dialog opens; closing it, however it is
 * closed, marks them seen in the browser and in the account.
 */
function PersonalizeSteps({
  initialSteps,
  seen
}: {
  initialSteps: readonly PersonalizeStep[]
  seen: readonly string[]
}): ReactElement | null {
  const { t } = useI18n()
  const { app } = useChatApp()
  const composer = useComposerChoice()
  const titleId = useId()
  // Fixed: the account data read again must not change the steps under the user
  const [steps] = useState(initialSteps)
  const [isOpen, setIsOpen] = useState(true)
  const [index, setIndex] = useState(0)
  const id = steps[index]
  if (!isOpen || !id) return null

  // The message field is saved once, when its step is left (Next or Done)
  const leave = (): void => {
    if (id === 'composer-choice') composer.save()
  }

  const close = (): void => {
    leave()
    // Ids written by a newer version stay: only ever added to
    const all = unionSteps(seen, steps)
    try {
      localStorage.setItem(STORAGE_KEYS.personalized, JSON.stringify(all))
    } catch {
      // Asked again on the next visit
    }
    // The other browsers of the account learn it; a refusal leaves the browser's memory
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
      {/* Mandatory (Dxxx): no onClose, so Escape and the backdrop do nothing */}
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

/**
 * The first visits ask how the app should look (D261), and a release that adds
 * a choice asks that choice alone, once. Each step has an id; the ids seen are
 * kept in the browser (`twake-chat.personalized`: `'1'` for the first three,
 * else a JSON list) and in the account data `app.twake.chat.personalized`, so
 * a new browser does not ask again. Nothing shows until the account data has
 * answered (or failed), so the dialog never flashes for who has seen it all.
 *
 * Used by: RoomsScreen.
 */
export function PersonalizeDialog(): ReactElement | null {
  const { app, accountKey } = useChatApp()
  // Read once: closing writes the storage, which must not close the dialog under the user
  const [local] = useState(readSeen)
  // Below 769 px the composer is always Modern: the step waits for a desktop
  const isPhone = useIsPhone()
  const account = useQuery({
    ...personalizedStepsQuery(app, accountKey),
    enabled: local !== null
  })
  if (local === null || account.data === undefined) return null
  const seen = unionSteps(local, account.data)
  const steps = PERSONALIZE_STEPS.filter(
    id => !seen.includes(id) && !(isPhone && id === 'composer-choice')
  )
  if (steps.length === 0) return null
  return <PersonalizeSteps initialSteps={steps} seen={seen} />
}
