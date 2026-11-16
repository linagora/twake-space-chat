import {
  type FocusEventHandler,
  type ReactElement,
  type ReactNode,
  type Ref
} from 'react'

import { Box } from '@linagora/twake-mui'

export interface CollapsingHeaderProps {
  collapsed: boolean
  /** The wrapper, to read its height. */
  headerRef?: Ref<HTMLDivElement>
  onFocus?: FocusEventHandler<HTMLElement>
  onBlur?: FocusEventHandler<HTMLElement>
  children: ReactNode
  'data-testid'?: string
}

/**
 * A block pinned at the top of its scroller that slides away and comes back.
 *
 * It must be the first child of the scrolling box. It is `position: sticky`
 * with an opaque background and moves with `transform: translateY(-100%)`,
 * so folding never changes the height of the scroller (a layout-based fold
 * resized it, moved `scrollTop` and made the header flip back and forth).
 * Folded, it is `inert` (the keyboard and assistive technology skip it) and
 * `aria-hidden`. No motion when the user asks for less
 * (prefers-reduced-motion).
 *
 * Used by: RoomList (title, search and chips on a phone).
 */
export function CollapsingHeader({
  collapsed,
  headerRef,
  onFocus,
  onBlur,
  children,
  'data-testid': testId
}: CollapsingHeaderProps): ReactElement {
  return (
    <Box
      ref={headerRef}
      data-testid={testId}
      data-collapsed={collapsed ? 'true' : 'false'}
      inert={collapsed}
      aria-hidden={collapsed || undefined}
      onFocus={onFocus}
      onBlur={onBlur}
      sx={{
        position: 'sticky',
        top: 0,
        zIndex: 1,
        bgcolor: 'background.paper',
        transform: collapsed ? 'translateY(-100%)' : 'none',
        transition: 'transform 200ms ease',
        '@media (prefers-reduced-motion: reduce)': { transition: 'none' }
      }}
    >
      {children}
    </Box>
  )
}
