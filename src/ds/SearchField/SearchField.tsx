// Local design system: the SearchBar of twake-mui, readable in the dark
// theme. Its root reads `theme.palette`, which keeps the light values once the
// theme switches through CSS variables: a light field on the dark sidebar.
// The background is set again through `sx`, which follows the colour scheme.
// To fix in twake-mui (use `theme.vars`), then remove.
// On a touch screen a small field is drawn medium: its text is 16 px, under
// which iOS zooms the page into it and never zooms back (D634). To fix in
// twake-mui too (16 px under `pointer: coarse`), then remove.
import { type ComponentProps, type ReactElement } from 'react'

import { Box, SearchBar, useMediaQuery } from '@linagora/twake-mui'

// The heights of the SearchBar, kept as a minimum
const MIN_HEIGHT = { small: 40, medium: 48, large: 56, auto: 0 }

/**
 * The search field of Chat: the SearchBar of twake-mui, flat and grey, and
 * medium instead of small on a touch screen (`pointer: coarse`, read by
 * `useMediaQuery`). Used by the room list, the emoji and GIF pickers, the
 * search of a room, the pickers of people and the permissions.
 */
export function SearchField({
  size: asked = 'small',
  ...props
}: ComponentProps<typeof SearchBar>): ReactElement {
  const isTouch = useMediaQuery('(pointer: coarse)')
  const size = isTouch && asked === 'small' ? 'medium' : asked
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
          minHeight: MIN_HEIGHT[size],
          paddingY: 0.5
        },
        // A `type="search"` field (the forum's, D949) has the clear button of
        // the SearchBar: not the one of the browser too
        '& input[type="search"]::-webkit-search-cancel-button': {
          display: 'none'
        },
        // Typing: white with a blue line around (« Search » of the sidebar
        // in Library Twake)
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
