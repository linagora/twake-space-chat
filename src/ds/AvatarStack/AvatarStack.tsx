import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

const SQUARE_RADIUS = '6px'

export function AvatarStack({
  children,
  isFlush = false,
  overlap = 6,
  ringColor,
  slotTestId,
  isSquare = false
}: {
  children: readonly ReactNode[]
  isFlush?: boolean
  overlap?: number
  ringColor?: string
  slotTestId?: string
  isSquare?: boolean
}): ReactElement {
  return (
    <Box
      component="span"
      sx={{ display: 'inline-flex', ml: isFlush ? 0 : 1 }}
      aria-hidden
    >
      {children.map((child, index) => (
        <Box
          key={index}
          component="span"
          data-testid={slotTestId}
          sx={{
            display: 'flex',
            ml: index === 0 ? 0 : `${String(-overlap)}px`,
            ...(ringColor && {
              borderRadius: isSquare ? SQUARE_RADIUS : '50%',
              boxShadow: `0 0 0 2px ${ringColor}`
            })
          }}
        >
          {child}
        </Box>
      ))}
    </Box>
  )
}
