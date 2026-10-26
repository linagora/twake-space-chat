// Local design system: the twake-mui Snackbar, centred in the main pane (the
// conversation column) rather than in the window. Only its place changes: its
// look is that of twake-mui. On a phone the pane is the whole screen.
// Candidate for twake-ui.
import { useLayoutEffect, useState, type ReactElement } from 'react'

import {
  Snackbar,
  useMediaQuery,
  useTheme,
  type SnackbarProps
} from '@linagora/twake-mui'

/** The `<main>` of ChatShell. */
const MAIN_ID = 'conversation'

export function PaneSnackbar(props: SnackbarProps): ReactElement {
  const theme = useTheme()
  const isNarrow = useMediaQuery(theme.breakpoints.down('md'))
  const [centre, setCentre] = useState<number | null>(null)
  const { open } = props
  useLayoutEffect(() => {
    const main = document.getElementById(MAIN_ID)
    if (!open || isNarrow || !main) {
      setCentre(null)
      return
    }
    const measure = (): void => {
      const { left, width } = main.getBoundingClientRect()
      setCentre(left + width / 2)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(main)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [open, isNarrow])
  return (
    <Snackbar
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      {...props}
      // The twake-mui snackbar is centred by `left: 50%` and a translation
      sx={
        centre === null
          ? undefined
          : { [theme.breakpoints.up('sm')]: { left: centre } }
      }
    />
  )
}
