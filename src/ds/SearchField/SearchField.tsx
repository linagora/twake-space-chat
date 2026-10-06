// Local design system: the SearchBar of twake-mui, readable in the dark
// theme. Its root reads `theme.palette`, which keeps the light values once the
// theme switches through CSS variables: a light field on the dark sidebar.
// The background is set again through `sx`, which follows the colour scheme.
// To fix in twake-mui (use `theme.vars`), then remove.
import { type ComponentProps, type ReactElement } from 'react'

import { Box, SearchBar } from '@linagora/twake-mui'

export function SearchField(
  props: ComponentProps<typeof SearchBar>
): ReactElement {
  return (
    <Box
      sx={{
        // Flat and grey, as the search of the Flutter Twake Chat
        '& > .MuiPaper-root': {
          backgroundColor: 'background.default',
          boxShadow: 'none',
          borderRadius: '12px'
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
