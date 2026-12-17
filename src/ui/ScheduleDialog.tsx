import { useId, useState, type ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField
} from '@linagora/twake-mui'

import { type InputMethod } from '@/application/analytics/events'

import { inputOf } from './analyticsCapture'
import {
  earliestFieldValue,
  futureMomentOf,
  toFieldValue
} from './scheduleMoment'
import { useI18n } from './useI18n'

export function ScheduleDialog({
  title,
  initialAt,
  isBusy = false,
  onConfirm,
  onCancel
}: {
  title: string
  initialAt?: number
  isBusy?: boolean
  onConfirm: (sendAt: number, input: InputMethod) => void
  onCancel: () => void
}): ReactElement {
  const { t } = useI18n()
  const titleId = useId()
  const [value, setValue] = useState(
    initialAt === undefined ? '' : toFieldValue(initialAt)
  )
  const [isRefused, setIsRefused] = useState(false)
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions()
  return (
    <Dialog
      open
      onClose={onCancel}
      size="small"
      aria-labelledby={titleId}
      data-testid="schedule-dialog"
    >
      <form>
        <DialogTitle id={titleId}>{title}</DialogTitle>
        <DialogContent>
          <TextField
            type="datetime-local"
            label={t('chat.scheduleWhen')}
            value={value}
            fullWidth
            margin="dense"
            error={isRefused}
            helperText={
              isRefused
                ? `${t('chat.scheduleNotInFuture')} · ${timeZone}`
                : timeZone
            }
            slotProps={{
              inputLabel: { shrink: true },
              htmlInput: {
                min: earliestFieldValue(Date.now()),
                'data-testid': 'schedule-when'
              }
            }}
            onChange={event => {
              setValue(event.target.value)
              setIsRefused(false)
            }}
          />
        </DialogContent>
        <DialogActions>
          <Button data-testid="schedule-cancel" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={isBusy}
            data-testid="schedule-confirm"
            onClick={event => {
              event.preventDefault()
              const sendAt = futureMomentOf(value, Date.now())
              if (sendAt === null) setIsRefused(true)
              else onConfirm(sendAt, inputOf(event.nativeEvent))
            }}
          >
            {t('chat.scheduleConfirm')}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}
