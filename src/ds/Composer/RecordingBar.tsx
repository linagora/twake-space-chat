// Local design system: the bar that takes the place of the composer while a
// voice message records (D54), drawn as the composer: the same pill field
// with Cancel and the time, and the same round blue Send beside it.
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
  /** « Recording 0:13 ». */
  time: string
  cancelLabel: string
  /** « Send », as the composer; the tooltip says what it sends. */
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
            // The field of the composer: its edge, its pill, its 4 px
            // (flush in Compact, as the composer)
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
          {/* Ticks each second: its width stays */}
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
