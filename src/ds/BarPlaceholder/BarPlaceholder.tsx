import { type ReactElement } from 'react'

import { Box, useTheme } from '@linagora/twake-mui'

// The height of the bar of the platform (twake-bar), whose client is not known
// yet: a bar of another height would move the whole page when it comes.
const PLATFORM_BAR_HEIGHT = '3rem'

export function BarPlaceholder(): ReactElement {
  const palette = useTheme().vars.palette
  return (
    <Box
      aria-hidden
      data-testid="bar-placeholder"
      sx={{
        height: PLATFORM_BAR_HEIGHT,
        backgroundColor: palette.background.paper,
        boxShadow: `inset 0 -1px 0 ${palette.divider}`
      }}
    />
  )
}
