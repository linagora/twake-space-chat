// Local design system: the header of a pane: avatar, title, subtitle,
// actions. Candidate for twake-ui.
import { useEffect, useRef, type ReactElement, type ReactNode } from 'react'

import { Box, Typography } from '@linagora/twake-mui'

export interface PaneHeaderProps {
  title: string
  subtitle?: string
  /** A mark before the title (a resolved thread). */
  titleMark?: ReactNode
  /** A picture before the title. */
  avatar?: ReactNode
  actions?: ReactNode
  /** h1 for the main area, h2 elsewhere. */
  level?: 1 | 2
  /** Before everything: the way back on a phone. */
  navigation?: ReactNode
  /**
   * A new value moves the focus to the title: a new view announces itself
   * to screen readers, and the keyboard starts from it (RGAA 12.x).
   */
  focusKey?: string
  /**
   * The title is read by screen readers only, and the header draws its
   * actions alone: inside a page that already names the view (Twake Space).
   */
  isTitleHidden?: boolean
}

// Out of sight, still read and focusable
const VISUALLY_HIDDEN = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap'
} as const

export function PaneHeader({
  title,
  subtitle,
  titleMark,
  avatar,
  actions,
  level = 2,
  navigation,
  focusKey,
  isTitleHidden = false
}: PaneHeaderProps): ReactElement {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (focusKey !== undefined) heading.current?.focus({ preventScroll: true })
  }, [focusKey])

  return (
    <Box
      data-testid="pane-header"
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        px: 2,
        flexShrink: 0,
        ...(isTitleHidden
          ? { justifyContent: 'flex-end', pt: 1 }
          : {
              minHeight: 56,
              backgroundColor: 'background.paper',
              borderBottom: 1,
              borderColor: 'divider'
            })
      }}
    >
      {navigation}
      {avatar}
      <Box sx={isTitleHidden ? VISUALLY_HIDDEN : { flex: 1, minWidth: 0 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
          {titleMark}
          <Typography
            variant="h5"
            component={level === 1 ? 'h1' : 'h2'}
            noWrap
            ref={heading}
            tabIndex={focusKey === undefined ? undefined : -1}
            sx={{ '&:focus': { outline: 'none' }, minWidth: 0 }}
          >
            {title}
          </Typography>
        </Box>
        {subtitle ? (
          <Typography
            variant="caption"
            color="text.secondary"
            component="p"
            noWrap
          >
            {subtitle}
          </Typography>
        ) : null}
      </Box>
      {actions}
    </Box>
  )
}
