import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

/**
 * An icon drawn in the primary blue of the theme (D902): a span whose colour
 * is `primary.main`, and the icon, which sets a fill of its own, follows it.
 *
 * Used by: MessageItem (the « AI » item of the message menu and its rows).
 */
export function PrimaryIcon({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        color: 'primary.main',
        '& svg, & svg *': { fill: 'currentColor' },
        // Keep fill="none" on the transparent box of some icons (CalendarToday),
        // or it turns into a coloured square
        '& svg [fill="none"]': { fill: 'none' }
      }}
    >
      {children}
    </Box>
  )
}
