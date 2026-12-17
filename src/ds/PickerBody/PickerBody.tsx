import { type ReactElement, type ReactNode } from 'react'

import { DialogContent, useMediaQuery, useTheme } from '@linagora/twake-mui'

import { noBarOnPhone } from '../noBarOnPhone'

export function usePickerDialog(): {
  size: 'medium'
  fullScreen: boolean
  slotProps: { paper: { sx?: { height: number; width: number } } }
} {
  const fullScreen = useMediaQuery(useTheme().breakpoints.down('md'))
  return {
    size: 'medium',
    fullScreen,
    slotProps: {
      paper: fullScreen ? {} : { sx: { height: 640, width: 480 } }
    }
  }
}

export function PickerBody({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <DialogContent dividers sx={[{ px: 0.5 }, noBarOnPhone]}>
      {children}
    </DialogContent>
  )
}
