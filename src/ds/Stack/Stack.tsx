// Local design system: a flex box with spacing in theme units, so screens
// lay out without `sx` (twake-react-app section 5). Candidate for twake-ui.
import {
  type ComponentProps,
  type ElementType,
  type ReactElement,
  type AriaRole,
  type ReactNode,
  type UIEvent
} from 'react'

import { Box } from '@linagora/twake-mui'

import { FloatingWindowsGap } from '../FloatingWindow/FloatingWindowsGap'
import { noBarOnPhone } from '../noBarOnPhone'
import { barShownOnScroll, showBarOnScroll } from '../scrollbarOnScroll'

export interface StackProps {
  direction?: 'row' | 'column'
  /** Theme spacing units. */
  gap?: number
  padding?: number
  paddingX?: number
  paddingY?: number
  /** Overrides the bottom of `padding` / `paddingY`. */
  paddingBottom?: number
  /** In px: the content stays this wide on a wide pane. */
  maxWidth?: number
  align?: 'start' | 'center' | 'end' | 'stretch' | 'baseline'
  justify?: 'start' | 'center' | 'end' | 'space-between'
  /** Takes the free space of its parent. */
  grow?: boolean
  /**
   * Takes the free space of its parent from this width (CSS `flex-basis`,
   * e.g. `12rem`) and never shrinks under its content: in a row that wraps,
   * what follows goes to the next line instead of overlapping it.
   */
  basis?: string
  /**
   * A fixed width (CSS length, e.g. `14rem`) that neither grows nor shrinks
   * in a row: what follows it stays in the same column whatever it holds.
   */
  width?: string
  /** Scrolls when its content is taller. */
  scroll?: boolean
  /** With `scroll`: CSS `scrollbar-gutter`, to keep the gutter on the page. */
  scrollbarGutter?: string
  /**
   * With `scroll`: the scroll bar keeps its place, hidden at rest and shown
   * while it scrolls (the panes of the chat screen; a dialog keeps its bar).
   */
  barOnScroll?: boolean
  /** With `scroll`: no bar at the phone width, touch scrolling stays. */
  isBarHiddenOnPhone?: boolean
  wrap?: boolean
  /** Stays at the top of its scrolling parent, on the paper. */
  sticky?: boolean
  textAlign?: 'left' | 'center' | 'right'
  component?: ElementType
  /** A live region (`status`) or a landmark of its own. */
  role?: AriaRole
  /** With `scroll`: called once the reader has scrolled 80 % of it. */
  onNearEnd?: () => void
  /** With `scroll`: called with the `scrollTop` at each scroll. */
  onScroll?: (scrollTop: number) => void
  /** With `component="form"`. */
  onSubmit?: ComponentProps<'form'>['onSubmit']
  /** With `component="form"`: the app says what is missing, not the browser. */
  noValidate?: boolean
  children?: ReactNode
  'data-testid'?: string
}

const NEAR_END = 0.8

const FLEX: Record<string, string> = {
  start: 'flex-start',
  end: 'flex-end',
  center: 'center',
  stretch: 'stretch',
  baseline: 'baseline',
  'space-between': 'space-between'
}

export function Stack({
  direction = 'column',
  gap = 0,
  padding,
  paddingX,
  paddingY,
  paddingBottom,
  maxWidth,
  align,
  justify,
  grow = false,
  basis,
  width,
  scroll = false,
  scrollbarGutter,
  barOnScroll = false,
  isBarHiddenOnPhone = false,
  wrap = false,
  sticky = false,
  textAlign,
  component = 'div',
  role,
  onNearEnd,
  onScroll,
  onSubmit,
  noValidate,
  children,
  'data-testid': testId
}: StackProps): ReactElement {
  return (
    <Box
      component={component}
      data-testid={testId}
      role={role}
      // A ref that returns its cleanup (React 19): the same function at each
      // render, so the mark of a scroll outlives a render
      ref={scroll && barOnScroll ? showBarOnScroll : undefined}
      onSubmit={onSubmit}
      noValidate={noValidate}
      onScroll={
        onNearEnd || onScroll
          ? (event: UIEvent<HTMLDivElement>) => {
              const element = event.currentTarget
              onScroll?.(element.scrollTop)
              if (
                onNearEnd &&
                element.scrollTop + element.clientHeight >=
                  element.scrollHeight * NEAR_END
              ) {
                onNearEnd()
              }
            }
          : undefined
      }
      sx={[
        {
          display: 'flex',
          flexDirection: direction,
          gap,
          // A list lines up with the rest: no bullets nor indent of the browser
          ...((component === 'ul' || component === 'ol') && {
            listStyle: 'none',
            m: 0
          }),
          // An undefined `p` would drop the 0 of a list and bring the indent back
          p:
            padding ??
            (component === 'ul' || component === 'ol' ? 0 : undefined),
          px: paddingX,
          py: paddingY,
          pb: paddingBottom,
          ...(maxWidth && { width: '100%', maxWidth }),
          alignItems: align ? FLEX[align] : undefined,
          justifyContent: justify ? FLEX[justify] : undefined,
          flexWrap: wrap ? 'wrap' : undefined,
          textAlign,
          ...(grow && { flex: 1, minWidth: 0, minHeight: 0 }),
          ...(basis && { flex: `1 1 ${basis}` }),
          ...(width && { flex: `0 0 ${width}`, width }),
          ...(scroll && barOnScroll && barShownOnScroll),
          // After it: a gutter asked by the caller wins over the one of the bar
          ...(scroll && {
            overflowY: 'auto',
            ...(scrollbarGutter && { scrollbarGutter })
          }),
          ...(sticky && {
            position: 'sticky',
            top: 0,
            zIndex: 1,
            bgcolor: 'background.paper',
            // A sticky box stops at the content edge of its scroller: the top
            // padding of the scroller (24 px for a twake-mui DialogContent)
            // stays open and the rows show through it. This band covers it.
            // ponytail: 24 px fits twake-mui dialogs; raise it for a deeper padding
            '&::before': {
              content: '""',
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: '100%',
              height: 24,
              bgcolor: 'background.paper'
            }
          })
        },
        scroll && isBarHiddenOnPhone && noBarOnPhone
      ]}
    >
      {children}
      {/* Its end clears the tabs of the thread windows */}
      {scroll ? <FloatingWindowsGap /> : null}
    </Box>
  )
}
