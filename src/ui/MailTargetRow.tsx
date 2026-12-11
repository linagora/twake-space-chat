import { type ReactElement } from 'react'

import { ListItemAvatar, ListItemText, Radio } from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'
import { PickRowButton } from '@/ds/PickRowButton/PickRowButton'
import { roomAvatarSize } from '@/ds/RoomRow/RoomRow'

import { PersonAvatar } from './PersonAvatar'
import { type MailTargetRow as Row } from './mailShareRows'

/**
 * One place of the screen of a shared e-mail: a radio row, the whole row is
 * the control (role `radio`), the Radio inside only draws the dot, out of the
 * tab order. Used by: MailShareScreen.
 */
export function MailTargetRow({
  row,
  isPicked,
  disabled,
  onPick
}: {
  row: Row
  isPicked: boolean
  disabled: boolean
  onPick: () => void
}): ReactElement {
  const isDense = useDense()
  return (
    <PickRowButton
      role="radio"
      aria-checked={isPicked}
      selected={isPicked}
      disabled={disabled}
      data-testid="mail-share-target"
      onClick={onPick}
    >
      <Radio
        edge="start"
        checked={isPicked}
        tabIndex={-1}
        disableRipple
        slotProps={{ input: { 'aria-hidden': true, readOnly: true } }}
      />
      <ListItemAvatar>
        <PersonAvatar
          name={row.name}
          mxcUrl={row.avatarUrl}
          size={roomAvatarSize(0, isDense)}
          inButton
        />
      </ListItemAvatar>
      <ListItemText
        primary={row.name}
        slotProps={{ primary: { noWrap: true, title: row.name } }}
      />
    </PickRowButton>
  )
}
