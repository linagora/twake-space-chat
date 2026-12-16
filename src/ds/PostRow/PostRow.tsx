// Local design system: a row of a list of posts: something before it (the
// vote), then a row that opens the post, as the rows of the room list.
// Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, ListItem } from '@linagora/twake-mui'

import { ListRowButton } from '@/ds/ListRow/ListRow'

/**
 * A `ListItem` holding `lead` (its own control, so no button sits in a
 * button) and the row button that opens the post; the open one is marked,
 * for the eye (`selected`) and for screen readers (`aria-current`).
 *
 * Used by: ForumPostRow.
 */
export function PostRow({
  lead,
  isOpen,
  onOpen,
  children,
  'data-testid': testId
}: {
  lead: ReactNode
  isOpen: boolean
  onOpen: () => void
  children: ReactNode
  'data-testid'?: string
}): ReactElement {
  return (
    <ListItem disablePadding sx={{ alignItems: 'center' }}>
      <Box sx={{ pl: 2.5, pr: 0.5 }}>{lead}</Box>
      <ListRowButton
        data-testid={testId}
        selected={isOpen}
        aria-current={isOpen ? 'true' : undefined}
        onClick={onOpen}
        sx={{ flex: 1, minWidth: 0, alignItems: 'flex-start', py: 1.25 }}
      >
        {children}
      </ListRowButton>
    </ListItem>
  )
}
