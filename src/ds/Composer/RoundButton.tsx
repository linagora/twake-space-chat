// Local design system: the round blue button at the end of the composer
// (Send, or the microphone while the field is empty) and of the bar that
// records a voice message, so that Send looks the same in both.
import { type ReactElement } from 'react'

import { useTheme } from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'
import { IconAction, type IconActionProps } from '@/ds/IconAction/IconAction'
import { CANNOT_HOVER } from '@/ds/hover'
import { pressable } from '@/ds/motion'

export function RoundButton({
  diameter,
  ...props
}: IconActionProps & {
  /** In px; absent: 48, or 40 in Compact. */
  diameter?: number
}): ReactElement {
  const theme = useTheme()
  // Compact (D328): 40 px, as the field of the composer
  const isDense = useDense()
  const size = diameter ?? (isDense ? 40 : 48)
  const palette = theme.vars.palette
  return (
    <IconAction
      {...props}
      sx={{
        ...pressable,
        width: size,
        height: size,
        // Round, as the send button of the Feed: the theme rounds every
        // button by 12 px with two classes, which `&&` outweighs
        '&&': { borderRadius: '50%' },
        // White in both themes: the contrast text of the dark theme is black
        color: palette.common.white,
        backgroundColor: palette.primary.main,
        '&:hover': {
          backgroundColor: palette.primary.dark,
          // A tap leaves no dark blue behind (D634)
          [CANNOT_HOVER]: { backgroundColor: palette.primary.main }
        },
        '&.Mui-disabled': {
          color: palette.common.white,
          backgroundColor: theme.alpha(palette.primary.main, 0.3)
        }
      }}
    />
  )
}
