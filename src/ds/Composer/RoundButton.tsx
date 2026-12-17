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
  diameter?: number
}): ReactElement {
  const theme = useTheme()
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
        '&&': { borderRadius: '50%' },
        color: palette.common.white,
        backgroundColor: palette.primary.main,
        '&:hover': {
          backgroundColor: palette.primary.dark,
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
