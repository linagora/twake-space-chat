import { type ReactElement } from 'react'

import { MenuItem, TextField } from '@linagora/twake-mui'

import { type RoomListItem } from '@/application/ports/ChatRepository'
import { SpaceLabel } from '@/ds/SpaceTree/SpaceLabel'

import { useI18n } from '../useI18n'
import { NO_PARENT } from './roomForm'

export type SpaceChoice = RoomListItem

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
  const labelOf = (entry: SpaceChoice): ReactElement => (
    <SpaceLabel name={entry.room.name} avatarUrl={entry.room.avatarUrl} />
  )
  return (
    <TextField
      select
      label={t('create.inSpace')}
      value={value}
      slotProps={{
        inputLabel: { shrink: true },
        htmlInput: { 'data-testid': 'create-parent' },
        select: {
          displayEmpty: true,
          renderValue: (selected: unknown) => {
            const chosen = spaces.find(entry => entry.room.id === selected)
            return chosen ? labelOf(chosen) : t('info.noSpace')
          },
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
          {labelOf(entry)}
        </MenuItem>
      ))}
    </TextField>
  )
}
