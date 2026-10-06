// Local design system: the header of a pane: avatar, title, subtitle,
// actions. Candidate for twake-ui.
import { useEffect, useRef, type ReactElement, type ReactNode } from 'react'

import { Box, Typography } from '@linagora/twake-mui'

export interface PaneHeaderProps {
  title: string
  subtitle?: string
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
}

export function PaneHeader({
  title,
  subtitle,
  avatar,
  actions,
  level = 2,
  navigation,
  focusKey
}: PaneHeaderProps): ReactElement {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (focusKey !== undefined) heading.current?.focus({ preventScroll: true })
  }, [focusKey])

  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        px: 2,
        minHeight: 56,
        backgroundColor: 'background.paper',
        borderBottom: 1,
        borderColor: 'divider',
        flexShrink: 0
      }}
    >
      {navigation}
      {avatar}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography
          variant="h5"
          component={level === 1 ? 'h1' : 'h2'}
          noWrap
          ref={heading}
          tabIndex={focusKey === undefined ? undefined : -1}
          sx={{ '&:focus': { outline: 'none' } }}
        >
          {title}
        </Typography>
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
