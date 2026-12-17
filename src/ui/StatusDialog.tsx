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

const PRESET_DOTS: Record<StatusPreset, ChoiceDot> = {
  available: 'success',
  away: 'warning',
  dnd: 'dnd',
  vacation: { emoji: '🏖️' },
  offline: 'disabled'
}

function shownPreset(
  isDoNotDisturb: boolean,
  kept: StatusPreset
): StatusPreset {
  if (isDoNotDisturb) return 'dnd'
  return kept === 'dnd' ? 'available' : kept
}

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
      void (async () => {
        const result = await app.profile.setStatus?.(next, 'pointer', preset)
        if (!result || result.ok) return
        queryClient.setQueryData(key, before)
        showActionFailed(t, result.error)
      })()
    }
  })
}

export function StatusDialog({
  onClose
}: {
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { userId } = useChatApp()
  const current = useStatus(userId)
  const [text, setText] = useState<string | null>(null)
  const saved = splitStatusEmoji(current ?? '')
  const [pickedEmoji, setPickedEmoji] = useState<string | null | undefined>()
  const emoji = pickedEmoji === undefined ? saved.emoji : pickedEmoji
  const titleId = useId()
  const display = useDisplayPreferences()
  const isDoNotDisturb = useDoNotDisturb() === true
  const [picked, setPicked] = useState<StatusPreset | null>(null)
  const preset = picked ?? shownPreset(isDoNotDisturb, display.statusPreset)
  const value = text ?? saved.text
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
