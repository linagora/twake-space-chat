import { type ReactElement, type ReactNode } from 'react'

import { Box, type Theme } from '@linagora/twake-mui'

/** The height of a pill of the header line, the actions and the pinned message alike. */
export const PILL_HEIGHT = 40

// Longhands: the shorthand is not read back by every browser-like engine
const ROUND = {
  borderTopLeftRadius: '20px',
  borderTopRightRadius: '20px',
  borderBottomLeftRadius: '20px',
  borderBottomRightRadius: '20px'
} as const

/**
 * The glass of a pill over the messages: the paper of the theme at 40 %, and
 * the messages under it blurred (8 px) so the text stays readable. A function
 * of the theme (alpha, dark scheme), spread into `sx`.
 *
 * Used by: pillSurface, PinnedPill.
 */
export const glassSurface = (theme: Theme) =>
  ({
    backgroundColor: theme.alpha(theme.vars.palette.background.paper, 0.4),
    backdropFilter: 'blur(8px)',
    WebkitBackdropFilter: 'blur(8px)',
    // The edge is a 1 px ring in the shadow (designer, 2026-12-14), no border
    boxShadow:
      '0 0 0 1px #0000000a, 0 2px 8px #0000000a, 0 4px 40px 8px #00000005',
    // A black ring is invisible on dark: white at 8 %, as shadows-1 drew there
    ...theme.applyStyles('dark', {
      boxShadow:
        '0 0 0 1px #ffffff14, 0 2px 8px #0000000a, 0 4px 40px 8px #00000005'
    })
  }) as const

/**
 * The look of a pill over the messages: rounded, a shadow ring and
 * the glass of `glassSurface` (D914; D913 had an opaque paper).
 *
 * Used by: ActionPill.
 */
export const pillSurface = (theme: Theme) =>
  ({
    ...ROUND,
    ...glassSurface(theme)
  }) as const

/**
 * The actions of a header in one rounded group, a pill with a shadow ring,
 * on translucent glass (D914).
 *
 * Used by: ChatPaneHeader (the header of a room).
 */
export function ActionPill({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <Box
      data-testid="header-actions"
      sx={theme => ({
        display: 'flex',
        alignItems: 'center',
        flexShrink: 0,
        gap: 0.25,
        px: 0.5,
        height: PILL_HEIGHT,
        ...pillSurface(theme)
      })}
    >
      {children}
    </Box>
  )
}
