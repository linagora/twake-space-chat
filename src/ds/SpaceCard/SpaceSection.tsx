// Local design system: the parts of the page of a space under its header. A
// titled section whose title line may hold an action, and the row of a
// channel to join: avatar, name, a line under it, and its own button.
// Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, ListItem, ListItemText } from '@linagora/twake-mui'

import { GroupLabel } from '../GroupLabel/GroupLabel'
import { ListRows } from '../ListRow/ListRow'
import { PanelSurface } from '../PanelCard/PanelCard'
import { capitalisedName } from '../capitalisedName'
import { rem } from '../rem'

/**
 * A section of the page: its title (a heading) with an optional action on the
 * same line, then its rows on a panel. No rows, no panel.
 */
export function SpaceSection({
  title,
  action,
  children,
  'data-testid': testId
}: {
  title: string
  action?: ReactNode
  /** The `ListItem`s of the section; none draws the title alone. */
  children?: ReactNode
  'data-testid': string
}): ReactElement {
  return (
    <section data-testid={testId}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 1,
          // The right edge of the panel below (its `mx: 2`); the title brings
          // its own `px: 2` on the left, as above any panel
          pr: 2,
          // One step between the button and the panel under it
          pb: action ? 1 : 0
        }}
      >
        <GroupLabel>{title}</GroupLabel>
        {/* The label pads 12 px above its text and 4 px below: the same
            8 px of margin brings the centre of the button to that of the text */}
        {action ? <Box sx={{ mt: 1 }}>{action}</Box> : null}
      </Box>
      {children ? (
        <PanelSurface isFlush>
          <ListRows disablePadding hasAvatars>
            {children}
          </ListRows>
        </PanelSurface>
      ) : null}
    </section>
  )
}

/** A channel to join: the row joins nothing, its `action` button does. */
export function JoinableChannel({
  name,
  detail,
  avatar,
  action,
  'data-testid': testId
}: {
  name: string
  /** « 7 members · topic ». */
  detail: string
  avatar: ReactNode
  action: ReactNode
  'data-testid': string
}): ReactElement {
  return (
    <ListItem data-testid={testId} sx={{ gap: 1 }}>
      {avatar}
      <ListItemText
        primary={name}
        secondary={detail}
        slotProps={{
          primary: {
            className: capitalisedName(name),
            noWrap: true,
            title: name,
            sx: { fontSize: rem(14), fontWeight: 500 }
          },
          secondary: { noWrap: true }
        }}
        sx={{ minWidth: 0 }}
      />
      <Box sx={{ flexShrink: 0 }}>{action}</Box>
    </ListItem>
  )
}
