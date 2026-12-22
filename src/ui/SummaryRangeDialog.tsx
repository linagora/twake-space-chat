import { useId, useState, type ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  TextField
} from '@linagora/twake-mui'

import { Stack } from '@/ds/Stack/Stack'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { useI18n } from './useI18n'

export function SummaryRangeDialog({
  open,
  onClose,
  onConfirm
}: {
  open: boolean
  onClose: () => void
  onConfirm: (range: { from: string; to: string }) => void
}): ReactElement {
  const { t } = useI18n()
  const titleId = useId()
  const today = new Date().toLocaleDateString('sv')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const field = (
    testId: string,
    label: string,
    value: string,
    set: (value: string) => void
  ): ReactElement => (
    <TextField
      type="date"
      size="small"
      label={label}
      value={value}
      slotProps={{
        htmlInput: { max: today, 'data-testid': testId },
        inputLabel: { shrink: true }
      }}
      onChange={event => {
        set(event.target.value)
      }}
    />
  )
  return (
    <Dialog
      open={open}
      size="small"
      aria-labelledby={titleId}
      data-testid="summary-range-dialog"
      onClose={onClose}
    >
      <ClosableDialogTitle id={titleId} focusesTitle onClose={onClose}>
        {t('summary.dialogTitle')}
      </ClosableDialogTitle>
      <DialogContent>
        <Stack gap={2} padding={0.5}>
          {field('summary-from', t('summary.from'), from, setFrom)}
          {field('summary-to', t('summary.to'), to, setTo)}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button
          variant="contained"
          data-testid="summary-range-confirm"
          disabled={from === '' || to === '' || from > to}
          onClick={() => {
            onClose()
            onConfirm({ from, to })
          }}
        >
          {t('summary.confirm')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
