import { useState, type ReactElement } from 'react'
import { useSearchParams } from 'react-router'

import { Button, Popover, TextField } from '@linagora/twake-mui'

import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/**
 * « Go to a date », beside `anchor` (the menu of the info panel): the
 * conversation reads back to that day (`?date=`).
 */
export function JumpToDate({
  roomId,
  anchor,
  onClose,
  onJumped
}: {
  roomId: string
  anchor: HTMLElement | null
  onClose: () => void
  /** The conversation shows that day: the info panel gives way to it. */
  onJumped: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [, setSearchParams] = useSearchParams()
  // YYYY-MM-DD in the time zone of the user (the format of Sweden is ISO)
  const today = new Date().toLocaleDateString('sv')
  const [date, setDate] = useState(today)

  return (
    <Popover anchorEl={anchor} open={anchor !== null} onClose={onClose}>
      <Stack
        component="form"
        direction="row"
        gap={1}
        padding={2}
        align="center"
      >
        <TextField
          type="date"
          size="small"
          label={t('info.date')}
          value={date}
          slotProps={{
            htmlInput: { max: today, 'data-testid': 'jump-date' },
            inputLabel: { shrink: true }
          }}
          onChange={event => {
            setDate(event.target.value)
          }}
        />
        <Button
          type="submit"
          variant="contained"
          data-testid="jump-go"
          disabled={date === ''}
          onClick={event => {
            event.preventDefault()
            onClose()
            app.tracking.trackUiAction({
              name: 'room_date_jumped',
              roomId,
              input: 'pointer'
            })
            setSearchParams({ date })
            onJumped()
          }}
        >
          {t('info.go')}
        </Button>
      </Stack>
    </Popover>
  )
}
