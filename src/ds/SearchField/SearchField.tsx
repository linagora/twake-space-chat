import { type ComponentProps, type ReactElement } from 'react'

import { Box, SearchBar, useMediaQuery } from '@linagora/twake-mui'

const MIN_HEIGHT = { small: 40, medium: 48, large: 56, auto: 0 }

export function SearchField({
  size: asked = 'small',
  ...props
}: ComponentProps<typeof SearchBar>): ReactElement {
  const isTouch = useMediaQuery('(pointer: coarse)')
  const size = isTouch && asked === 'small' ? 'medium' : asked
  return (
    <Box
      sx={{
        '& > .MuiPaper-root': {
          backgroundColor: 'background.default',
          boxShadow: 'none',
          borderRadius: '100px',
          height: 'auto',
          minHeight: MIN_HEIGHT[size],
          paddingY: 0.5
        },
        '& input[type="search"]::-webkit-search-cancel-button': {
          display: 'none'
        },
        '& > .MuiPaper-root:focus-within': {
          backgroundColor: 'background.paper',
          boxShadow: theme =>
            `inset 0 0 0 1px ${theme.vars.palette.primary.main}`
        }
      }}
    >
      <SearchBar {...props} size={size} />
    </Box>
  )
}
