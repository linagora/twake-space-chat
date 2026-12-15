import {
  type UseMutationResult,
  useMutation,
  useQueryClient
} from '@tanstack/react-query'
import { useId, useState, type ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  TextField
} from '@linagora/twake-mui'

import {
  MAX_STATUS_LENGTH,
  splitStatusEmoji,
  STATUS_PRESETS,
  type StatusPreset
} from '@/domain/text'
import { ProfileChoices, type ChoiceDot } from '@/ds/ProfileCard/ProfileCard'
import { Stack } from '@/ds/Stack/Stack'
import { isSubmitEnter } from '@/ds/imeEnter'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { StatusEmojiPicker } from './StatusEmojiPicker'
import { useChatApp } from './chatAppContext'
import { saveStatusPreset, useDisplayPreferences } from './displayPreferences'
import { lengthHint } from './lengthHint'
import { chatKeys } from './queries'
import { showActionFailed } from './toasts'
import { useDoNotDisturb, useSaveDoNotDisturb } from './useDoNotDisturb'
import { useI18n } from './useI18n'
import { useStatus } from './useStatus'

/** The colour of each presence: green, orange, red, a beach, grey (D781). */
const PRESET_DOTS: Record<StatusPreset, ChoiceDot> = {
  available: 'success',
  away: 'warning',
  dnd: 'dnd',
  vacation: { emoji: '🏖️' },
  offline: 'disabled'
}

/** The preset the dialog starts on: the master rule, else the one kept. */
function shownPreset(
  isDoNotDisturb: boolean,
  kept: StatusPreset
): StatusPreset {
  if (isDoNotDisturb) return 'dnd'
  // A `dnd` kept by an earlier version means nothing: the rule says it
  return kept === 'dnd' ? 'available' : kept
}

/**
 * Saves the status with its preset, as a TanStack mutation. The master rule
 * goes first when the preset changes it (D652): refused, it says so in a
 * toast (`useSaveDoNotDisturb`) and nothing else is saved. Then the status
 * is shown at once (optimistic `setQueryData`), the preset is kept on the
 * device and the dialog closes: the server may ask to wait (rate limit), and
 * nobody waits for it (#1255). A status the server finally refuses shows an
 * error toast and the previous status comes back. Used by StatusDialog.
 */
function useSaveStatus(
  preset: StatusPreset,
  isDoNotDisturb: boolean,
  on: { ruleRefused: () => void; saved: () => void }
): UseMutationResult<void, Error, string | null> {
  const { t } = useI18n()
  const { app, accountKey, userId } = useChatApp()
  const queryClient = useQueryClient()
  const saveDoNotDisturb = useSaveDoNotDisturb()
  return useMutation({
    mutationFn: async (next: string | null) => {
      const wantsDoNotDisturb = preset === 'dnd'
      if (
        wantsDoNotDisturb !== isDoNotDisturb &&
        !(await saveDoNotDisturb(wantsDoNotDisturb))
      ) {
        on.ruleRefused()
        return
      }
      const key = chatKeys.status(accountKey, userId)
      const before = queryClient.getQueryData(key)
      queryClient.setQueryData(key, next?.trim() ? next.trim() : null)
      saveStatusPreset(preset)
      on.saved()
      // Not awaited: the dialog is gone when the answer comes
      void (async () => {
        const result = await app.profile.setStatus?.(next, 'pointer', preset)
        if (!result || result.ok) return
        queryClient.setQueryData(key, before)
        showActionFailed(t, result.error)
      })()
    }
  })
}

/**
 * The user picks a preset and writes their status, or clears it (D54, D439).
 *
 * « Do not disturb » is the master push rule of the account (D652): the
 * preset shows it, read with `useDoNotDisturb`, whatever the device kept;
 * the other presets are kept on the device. Saving (`useSaveStatus`) writes
 * the rule first when the preset changes it; a refused rule shows an error
 * toast, saves nothing and shows the preset as before.
 *
 * Used by: AppFrame (the account menu) and ProfileSettings.
 */
export function StatusDialog({
  onClose
}: {
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { userId } = useChatApp()
  const current = useStatus(userId)
  // The field starts from the saved status once it is read
  const [text, setText] = useState<string | null>(null)
  // The emoji is the first grapheme of the status (`🏖️ Off`); undefined: the
  // saved one, null: removed
  const saved = splitStatusEmoji(current ?? '')
  const [pickedEmoji, setPickedEmoji] = useState<string | null | undefined>()
  const emoji = pickedEmoji === undefined ? saved.emoji : pickedEmoji
  const titleId = useId()
  const display = useDisplayPreferences()
  const isDoNotDisturb = useDoNotDisturb() === true
  const [picked, setPicked] = useState<StatusPreset | null>(null)
  const preset = picked ?? shownPreset(isDoNotDisturb, display.statusPreset)
  const value = text ?? saved.text
  // The 60 characters hold for the whole string, emoji and space included
  const maxLength = MAX_STATUS_LENGTH - (emoji ? emoji.length + 1 : 0)
  const whole = emoji ? `${emoji} ${value}` : value

  const save = useSaveStatus(preset, isDoNotDisturb, {
    ruleRefused: () => {
      setPicked(null)
    },
    saved: onClose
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
        <Stack direction="row" align="center" gap={1}>
          <StatusEmojiPicker emoji={emoji} onChange={setPickedEmoji} />
          <TextField
            fullWidth
            margin="normal"
            label={t('status.field')}
            placeholder={t('status.placeholder')}
            value={value}
            // The counter of the poll fields (D344); a longer status pasted
            // in is still cut by setStatus
            helperText={lengthHint(value, maxLength)}
            slotProps={{
              htmlInput: {
                maxLength,
                'data-testid': 'status-field'
              }
            }}
            onChange={event => {
              setText(event.target.value)
            }}
            onKeyDown={event => {
              if (isSubmitEnter(event)) save.mutate(whole)
            }}
          />
        </Stack>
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
            save.mutate(whole)
          }}
        >
          {t('status.save')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
