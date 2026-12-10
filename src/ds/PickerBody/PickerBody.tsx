// Local design system: the body of a dialog that holds the people picker,
// divided from its title and its actions as a twake-mui `DialogContent`, with
// no scroll bar at the phone width (touch scrolling stays). Candidate for
// twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { DialogContent, useMediaQuery, useTheme } from '@linagora/twake-mui'

import { noBarOnPhone } from '../noBarOnPhone'

/**
 * Props of the picker dialogs: full screen at the phone width of the app, else
 * a steady 640 px (the dialog stops at the screen, its default `max-height`),
 * so that the footer unfolding and the people added never move the rows. The
 * body takes the free space. The size is `medium` because the theme of
 * twake-mui gives a `small` dialog below 1280 px an `auto` height and a
 * margin, which a full screen cannot undo. The width is 480 px, that of a small
 * dialog: the theme caps a `medium` paper at 544 px with `.medium`, a rule of
 * two classes that a `maxWidth` here (one class) never beats, so `width` is set
 * instead, under that cap.
 */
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
    // 4 px at the sides: with the 16 px of the search the field sits 20 px in
    <DialogContent dividers sx={[{ px: 0.5 }, noBarOnPhone]}>
      {children}
    </DialogContent>
  )
}
