import { type ReactElement } from 'react'

import { MenuItem, TextField } from '@linagora/twake-mui'

import { type RoomListItem } from '@/application/ports/ChatRepository'
import { SpaceLabel } from '@/ds/SpaceTree/SpaceLabel'

import { useI18n } from '../useI18n'
import { NO_PARENT } from './roomForm'

/** A space the user may add a room to. */
export type SpaceChoice = RoomListItem

/**
 * « In the space »: « No space » or one of the spaces the user may add to,
 * each with its logo. Shared by a Broadcast (D688) and the other rooms.
 * Used by: CreateRoomView.
 */
export function ParentSelect({
  value,
  spaces,
  onChange
}: {
  value: string
  spaces: readonly SpaceChoice[]
  onChange: (parent: string) => void
}): ReactElement {
  const { t } = useI18n()
  return (
    <TextField
      select
      label={t('create.inSpace')}
      value={value}
      slotProps={{
        // « No space » is shown in the closed field: the label stays on the
        // border, never over it (D711)
        inputLabel: { shrink: true },
        htmlInput: { 'data-testid': 'create-parent' },
        select: {
          // « No space » is the empty value: show it, not a blank
          displayEmpty: true,
          SelectDisplayProps: {
            'data-testid': 'create-parent-select'
          } as object
        }
      }}
      onChange={event => {
        onChange(event.target.value)
      }}
    >
      <MenuItem value={NO_PARENT} data-testid="create-parent-none">
        <SpaceLabel name={t('info.noSpace')} hasNoAvatar />
      </MenuItem>
      {spaces.map(entry => (
        <MenuItem
          key={entry.room.id}
          value={entry.room.id}
          data-testid="create-parent-space"
        >
          <SpaceLabel name={entry.room.name} avatarUrl={entry.room.avatarUrl} />
        </MenuItem>
      ))}
    </TextField>
  )
}
