// Local design system: the round blue button at the end of the composer
// (Send, or the microphone while the field is empty) and of the bar that
// records a voice message, so that Send looks the same in both.
import { type ReactElement } from 'react'

import { useTheme } from '@linagora/twake-mui'

import { IconAction, type IconActionProps } from '@/ds/IconAction/IconAction'

export function RoundButton(props: IconActionProps): ReactElement {
  const theme = useTheme()
  const palette = theme.vars.palette
  return (
    <IconAction
      {...props}
      sx={{
        width: 48,
        height: 48,
        // Round, as the send button of the Feed: the theme rounds every
        // button by 12 px with two classes, which `&&` outweighs
        '&&': { borderRadius: '50%' },
        color: palette.primary.contrastText,
        backgroundColor: palette.primary.main,
        '&:hover': { backgroundColor: palette.primary.dark },
        '&.Mui-disabled': {
          color: palette.primary.contrastText,
          backgroundColor: theme.alpha(palette.primary.main, 0.3)
        }
      }}
    />
  )
}
