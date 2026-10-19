// Local design system: the SearchBar of twake-mui, readable in the dark
// theme. Its root reads `theme.palette`, which keeps the light values once the
// theme switches through CSS variables: a light field on the dark sidebar.
// The background is set again through `sx`, which follows the colour scheme.
// To fix in twake-mui (use `theme.vars`), then remove.
import { type ComponentProps, type ReactElement } from 'react'

import { Box, SearchBar } from '@linagora/twake-mui'

// The heights of the SearchBar, kept as a minimum
const MIN_HEIGHT = { small: 40, medium: 48, large: 56, auto: 0 }

export function SearchField(
  props: ComponentProps<typeof SearchBar>
): ReactElement {
  return (
    <Box
      sx={{
        // Flat, grey and round, as the SearchBar of the Twake Matrix Figma
        // (node 43810:35906): no border, no shadow
        '& > .MuiPaper-root': {
          backgroundColor: 'background.default',
          boxShadow: 'none',
          borderRadius: '100px',
          // Grows with what wraps in it (the people picked), never over
          // what is above
          height: 'auto',
          minHeight: MIN_HEIGHT[props.size ?? 'small'],
          paddingY: 0.5
        },
        '& > .MuiPaper-root:focus-within': {
          backgroundColor: 'background.paper'
        }
      }}
    >
      <SearchBar {...props} />
    </Box>
  )
}
