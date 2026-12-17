import { type ReactElement } from 'react'

import { Cross, Icon, Send } from '@linagora/twake-icons'
import { Box, Typography } from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'
import { IconAction } from '@/ds/IconAction/IconAction'
import { tabularNums } from '@/ds/text'

import { RoundButton } from './RoundButton'
import { wallpaper } from '../wallpaper'

export function RecordingBar({
  time,
  cancelLabel,
  sendLabel,
  sendTooltip,
  onCancel,
  onSend
}: {
  time: string
  cancelLabel: string
  sendLabel: string
  sendTooltip: string
  onCancel: () => void
  onSend: () => void
}): ReactElement {
  const isDense = useDense()
  return (
    <Box
      sx={theme => ({ p: isDense ? 1 : 2, pt: 1, ...wallpaper(theme) })}
      data-testid="voice-recorder"
    >
      <Box sx={{ display: 'flex', alignItems: 'flex-end', gap: 1 }}>
        <Box
          sx={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
            p: isDense ? 0 : '4px',
            minHeight: isDense ? 40 : 48,
            border: 1,
            borderColor: 'divider',
            borderRadius: '22px',
            backgroundColor: 'background.paper'
          }}
        >
          <IconAction
            size="small"
            label={cancelLabel}
            data-testid="voice-cancel"
            onClick={onCancel}
          >
            <Icon icon={Cross} size={24} />
          </IconAction>
          <Typography data-testid="voice-elapsed" sx={tabularNums}>
            {time}
          </Typography>
        </Box>
        <RoundButton
          label={sendLabel}
          tooltip={sendTooltip}
          data-testid="voice-send"
          onClick={onSend}
        >
          <Icon icon={Send} size={20} />
        </RoundButton>
      </Box>
    </Box>
  )
}
