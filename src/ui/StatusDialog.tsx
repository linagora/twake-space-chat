import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useId, useState, type ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  TextField,
  Typography
} from '@linagora/twake-mui'

import {
  MAX_STATUS_LENGTH,
  STATUS_PRESETS,
  type StatusPreset
} from '@/domain/text'
import { ProfileChoices, type ChoiceDot } from '@/ds/ProfileCard/ProfileCard'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { saveStatusPreset, useDisplayPreferences } from './displayPreferences'
import { lengthHint } from './lengthHint'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'
import { useStatus } from './useStatus'

/** The colour of each presence: green, orange, red, a beach, grey (D647). */
const PRESET_DOTS: Record<StatusPreset, ChoiceDot> = {
  available: 'success',
  away: 'warning',
  dnd: 'error',
  vacation: { emoji: '🏖️' },
  offline: 'disabled'
}

/** The user picks a preset and writes their status, or clears it (D54, D439). */
export function StatusDialog({
  onClose
}: {
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey, userId } = useChatApp()
  const queryClient = useQueryClient()
  const current = useStatus(userId)
  // The field starts from the saved status once it is read
  const [text, setText] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const titleId = useId()
  const display = useDisplayPreferences()
  const [picked, setPicked] = useState<StatusPreset | null>(null)
  const preset = picked ?? display.statusPreset
  const value = text ?? current ?? ''

  const save = useMutation({
    mutationFn: async (next: string | null) =>
      app.profile.setStatus?.(next, 'pointer', preset),
    onSuccess: async result => {
      if (!result) return
      if (!result.ok) {
        setProblem(
          t('status.failed', { reason: describeError(t, result.error) })
        )
        return
      }
      // Do not disturb goes with the mode of the same name
      saveStatusPreset(preset)
      await queryClient.invalidateQueries({
        queryKey: chatKeys.status(accountKey, userId)
      })
      onClose()
    }
  })
  const isSaving = save.isPending

  return (
    <Dialog
      data-testid="status-dialog"
      open
      size="small"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <ClosableDialogTitle id={titleId} onClose={onClose}>
        {t('status.title')}
      </ClosableDialogTitle>
      <DialogContent>
        <ProfileChoices
          label={t('status.presets')}
          value={preset}
          choices={STATUS_PRESETS.map(choice => ({
            value: choice,
            label: t(`status.${choice}`),
            testId: `status-preset-${choice}`,
            dot: PRESET_DOTS[choice]
          }))}
          onChange={value => {
            const next = STATUS_PRESETS.find(choice => choice === value)
            if (next) setPicked(next)
          }}
        />
        <TextField
          fullWidth
          margin="normal"
          label={t('status.field')}
          placeholder={t('status.placeholder')}
          value={value}
          // The counter of the poll fields (D344); a longer status pasted
          // in is still cut by setStatus
          helperText={lengthHint(value, MAX_STATUS_LENGTH)}
          slotProps={{
            htmlInput: {
              maxLength: MAX_STATUS_LENGTH,
              'data-testid': 'status-field'
            }
          }}
          onChange={event => {
            setText(event.target.value)
          }}
          onKeyDown={event => {
            if (event.key === 'Enter') save.mutate(value)
          }}
        />
        {problem ? (
          <Typography variant="body2" color="error" role="alert">
            {problem}
          </Typography>
        ) : null}
      </DialogContent>
      <DialogActions>
        <Button
          data-testid="status-clear"
          disabled={isSaving || current === null}
          onClick={() => {
            save.mutate(null)
          }}
        >
          {t('status.clear')}
        </Button>
        <Button
          variant="contained"
          data-testid="status-save"
          disabled={isSaving}
          onClick={() => {
            save.mutate(value)
          }}
        >
          {t('status.save')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
