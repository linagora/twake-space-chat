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

// On the paper, the element that is the dialog (the root only holds it);
// `role` is the one MUI gives it
const PAPER = { role: 'dialog', 'data-testid': 'schedule-dialog' }

/**
 * The picker of « Schedule message » and of « Change time » (#1185): one
 * date-and-time field, the time zone of the device under it, Schedule and
 * Cancel. Only a moment after now is confirmed; another one keeps the dialog
 * open and says why under the field.
 *
 * How it works: the field is the browser's own `datetime-local` (no picker
 * library), which writes the wall clock of the device; `futureMomentOf`
 * turns it into an absolute moment. `min` only guides the native picker: the
 * check is done here, on Schedule.
 *
 * Used by: useScheduleMessage (the composer), ScheduledMessagesView.
 */
export function ScheduleDialog({
  title,
  initialAt,
  isBusy = false,
  onConfirm,
  onCancel
}: {
  title: string
  /** The moment the field starts on (a message already scheduled). */
  initialAt?: number
  /** The request is on its way: no second one. */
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
      slotProps={{ paper: PAPER }}
    >
      {/* A form: Enter in the field presses Schedule */}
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
            // The zone the moment is read in, always; the refusal before it
            helperText={
              isRefused
                ? `${t('chat.scheduleNotInFuture')} · ${timeZone}`
                : timeZone
            }
            slotProps={{
              // The native field always shows its pattern: the label above it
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
            // The click, or the one the browser makes of Enter in the field
            // (`detail` 0): it says how the user confirmed, the form does not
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
