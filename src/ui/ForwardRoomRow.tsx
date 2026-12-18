import { type ReactElement } from 'react'

import {
  Checkbox,
  ListItem,
  ListItemAvatar,
  ListItemText
} from '@linagora/twake-mui'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { useDense } from '@/ds/Density/Density'
import { PickRowButton } from '@/ds/PickRowButton/PickRowButton'
import { roomAvatarSize } from '@/ds/RoomRow/RoomRow'

import { PersonAvatar } from './PersonAvatar'
import { roomLabel } from './rankRooms'

export function ForwardRoomRow({
  entry,
  name,
  isPicked,
  disabled,
  onToggle
}: {
  entry: RoomListEntry
  name: string
  isPicked: boolean
  disabled: boolean
  onToggle: () => void
}): ReactElement {
  const isDense = useDense()
  return (
    <ListItem disablePadding>
      <PickRowButton
        role="checkbox"
        aria-checked={isPicked}
        selected={isPicked}
        disabled={disabled}
        data-testid="forward-room"
        onClick={onToggle}
      >
        <Checkbox
          edge="start"
          checked={isPicked}
          tabIndex={-1}
          disableRipple
          slotProps={{
            input: { 'aria-hidden': true, readOnly: true }
          }}
        />
        <ListItemAvatar>
          <PersonAvatar
            name={roomLabel(entry)}
            mxcUrl={entry.room.avatarUrl ?? null}
            size={roomAvatarSize(0, isDense)}
          />
        </ListItemAvatar>
        <ListItemText
          primary={name}
          slotProps={{ primary: { noWrap: true, title: name } }}
        />
      </PickRowButton>
    </ListItem>
  )
}
