import { useState, type ReactElement } from 'react'
import { useSearchParams } from 'react-router'

import { CalendarToday, Icon } from '@linagora/twake-icons'
import { Button, Popover, TextField } from '@linagora/twake-mui'

import { PanelTile } from '@/ds/PanelTile/PanelTile'
import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/** « Go to a date »: the conversation reads back to that day (`?date=`). */
export function JumpToDate({ roomId }: { roomId: string }): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [, setSearchParams] = useSearchParams()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  // YYYY-MM-DD in the time zone of the user (the format of Sweden is ISO)
  const today = new Date().toLocaleDateString('sv')
  const [date, setDate] = useState(today)

  return (
    <>
      <PanelTile
        data-testid="jump-to-date"
        icon={<Icon icon={CalendarToday} />}
        label={t('info.jumpToDate')}
        onClick={setAnchor}
      />
      <Popover
        anchorEl={anchor}
        open={anchor !== null}
        onClose={() => {
          setAnchor(null)
        }}
      >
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
              setAnchor(null)
              app.trackUiAction({
                name: 'room_date_jumped',
                roomId,
                input: 'pointer'
              })
              setSearchParams({ date })
            }}
          >
            {t('info.go')}
          </Button>
        </Stack>
      </Popover>
    </>
  )
}
