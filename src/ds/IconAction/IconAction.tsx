// Local design system: a button drawn as an icon, named by a tooltip that
// shows on hover and on keyboard focus, stays while the pointer is over it
// and closes on Escape (WCAG 1.4.13), where the native `title` shows on
// hover only. Candidate for twake-ui.
import { type ReactElement } from 'react'

import {
  Box,
  IconButton,
  Tooltip,
  type IconButtonProps,
  type Theme
} from '@linagora/twake-mui'

export type IconActionProps = Omit<IconButtonProps, 'title'> & {
  /** The name of the button, read by screen readers. */
  label: string
  /** What the tooltip says, when shorter than `label`. */
  tooltip?: string
  /** A link drawn as an icon (the button renders an `a`). */
  href?: string
  /** Where the link opens (`_blank` for another app). */
  target?: string
  rel?: string
}

// What places an element in its row: the row places the box, not the button
const PLACEMENT =
  /^(order|alignSelf|flex|flexGrow|flexShrink|flexBasis|m[trblxy]?|margin.*)$/

type ButtonSx = IconButtonProps['sx']
// The object form of `sx`, without its function and array forms
type StyleObject = Exclude<
  ButtonSx,
  readonly unknown[] | ((theme: Theme) => unknown) | null | undefined
>
const isStyleObject = (sx: ButtonSx): sx is StyleObject =>
  typeof sx === 'object' && sx !== null && !Array.isArray(sx)

/**
 * Splits an object `sx` into what goes on the box (its place in the row) and
 * what goes on the button; a function or array `sx` stays on the button.
 */
function splitPlacement(sx: ButtonSx): {
  box: StyleObject
  button: ButtonSx
} {
  if (!isStyleObject(sx)) return { box: {}, button: sx }
  const entries = Object.entries(sx)
  return {
    box: Object.fromEntries(entries.filter(([key]) => PLACEMENT.test(key))),
    button: Object.fromEntries(entries.filter(([key]) => !PLACEMENT.test(key)))
  }
}

/**
 * A button drawn as an icon, named for screen readers by `label` and for the
 * eye by a tooltip.
 *
 * How it works: the button sits in a span, always there, that the `Tooltip`
 * listens on. That span is what a flex row places, so the placement keys of
 * `sx` (order, align-self, flex sizing, margins) go on it, the rest on the
 * button.
 * Used by: most icon buttons of `ds/` and `ui/` (the composer, headers,
 * dialogs, the call screens).
 */
export function IconAction({
  label,
  tooltip,
  sx,
  ...props
}: IconActionProps): ReactElement {
  const { box, button } = splitPlacement(sx)
  return (
    <Tooltip
      title={tooltip ?? label}
      // The button has its name: the tip describes, it does not name the
      // box around it
      describeChild
      // A tip left by a focus goes with its button: a message menu closed
      // with Escape gives the focus back to a button that then hides
      slotProps={{
        popper: {
          sx: {
            '&[data-popper-reference-hidden]': {
              visibility: 'hidden',
              pointerEvents: 'none'
            }
          }
        }
      }}
    >
      {/* Always in a box: a disabled button gets no pointer event, and a
          box added only then would make a new button and lose the focus */}
      <Box component="span" sx={{ display: 'inline-flex', ...box }}>
        <IconButton aria-label={label} sx={button} {...props} />
      </Box>
    </Tooltip>
  )
}
