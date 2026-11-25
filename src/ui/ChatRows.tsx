import { type ReactElement } from 'react'

import { ListItem, ListItemText } from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'
import { GroupLabel } from '@/ds/GroupLabel/GroupLabel'
import { ListRowButton, ListRows } from '@/ds/ListRow/ListRow'
import { PanelSurface } from '@/ds/PanelCard/PanelCard'
import { roomAvatarSize } from '@/ds/RoomRow/RoomRow'
import { capitalisedName } from '@/ds/capitalisedName'
import { rem } from '@/ds/rem'

import { PersonAvatar } from './PersonAvatar'

export interface ChatRow {
  id: string
  name: string
  avatarUrl: string | null
}

/**
 * A titled card of chats, with the rows of the room list: avatar, one line
 * cut by an ellipsis, the whole row opens the chat. « Chats in common » of a
 * profile and the channels of a space.
 */
export function ChatRows({
  title,
  rows,
  onOpen,
  testId,
  rowTestId
}: {
  title: string
  rows: readonly ChatRow[]
  onOpen: (id: string) => void
  testId: string
  rowTestId: string
}): ReactElement {
  const isDense = useDense()
  return (
    <div data-testid={testId}>
      <GroupLabel>{title}</GroupLabel>
      <PanelSurface isFlush>
        <ListRows disablePadding hasAvatars>
          {rows.map(row => (
            <ListItem key={row.id} disablePadding>
              <ListRowButton
                data-testid={rowTestId}
                onClick={() => {
                  onOpen(row.id)
                }}
              >
                <PersonAvatar
                  name={row.name}
                  mxcUrl={row.avatarUrl}
                  size={roomAvatarSize(0, isDense)}
                />
                <ListItemText
                  primary={row.name}
                  slotProps={{
                    primary: {
                      className: capitalisedName(row.name),
                      noWrap: true,
                      title: row.name,
                      sx: {
                        fontSize: rem(14),
                        fontWeight: 500,
                        letterSpacing: '0.25px'
                      }
                    }
                  }}
                />
              </ListRowButton>
            </ListItem>
          ))}
        </ListRows>
      </PanelSurface>
    </div>
  )
}
