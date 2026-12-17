import { type ReactElement, type ReactNode } from 'react'

import { Box, ListItem, ListItemText } from '@linagora/twake-mui'

import { GroupLabel } from '../GroupLabel/GroupLabel'
import { ListRows } from '../ListRow/ListRow'
import { PanelSurface } from '../PanelCard/PanelCard'
import { capitalisedName } from '../capitalisedName'
import { rem } from '../rem'

export function SpaceSection({
  title,
  action,
  children,
  'data-testid': testId
}: {
  title: string
  action?: ReactNode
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
          pr: 2,
          pb: action ? 1 : 0
        }}
      >
        <GroupLabel>{title}</GroupLabel>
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

export function JoinableChannel({
  name,
  detail,
  avatar,
  action,
  'data-testid': testId
}: {
  name: string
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
