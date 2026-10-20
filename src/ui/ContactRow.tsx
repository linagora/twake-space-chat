import { type ReactElement, type ReactNode } from 'react'

import {
  ListItem,
  ListItemText,
  type ListItemButtonProps
} from '@linagora/twake-mui'

import { type Contact } from '@/domain/contact'
import { Highlight } from '@/ds/Highlight/Highlight'
import { ListRowButton } from '@/ds/ListRow/ListRow'
import { roomAvatarSize } from '@/ds/RoomRow/RoomRow'
import { rem } from '@/ds/rem'

import { PersonAvatar } from './PersonAvatar'
import { usePresence, usePresenceText } from './useStatus'

/**
 * A person as a row: avatar, name, last seen (D179) or the e-mail when the
 * server hides the presence. The one row of the Contacts tab and of the
 * Create flow (D231); `end` is the tick of a person picked for a group.
 */
export function ContactRow({
  contact,
  query,
  end,
  ...button
}: {
  contact: Contact
  query: string
  end?: ReactNode
} & ListItemButtonProps & { 'data-testid'?: string }): ReactElement {
  const presence = usePresenceText(contact.userId)
  const isOnline = usePresence(contact.userId)?.isOnline === true
  const secondary = contact.emails[0] ?? contact.userId
  return (
    <ListItem disablePadding>
      <ListRowButton {...button}>
        <PersonAvatar
          name={contact.displayName}
          mxcUrl={contact.avatarUrl}
          size={roomAvatarSize(0, false)}
        />
        <ListItemText
          // The name as in the room list; under it, in the secondary colour
          primary={<Highlight text={contact.displayName} query={query} />}
          slotProps={{
            primary: {
              noWrap: true,
              sx: {
                fontSize: rem(14),
                fontWeight: 500,
                letterSpacing: '0.25px'
              }
            },
            secondary: {
              noWrap: true,
              variant: 'caption',
              // « Online » in blue, as the « Contact list » of Library Twake
              sx: {
                fontWeight: 500,
                ...(isOnline && { color: 'primary.main' })
              },
              // A long address cut by its ellipsis shows whole on hover
              title: presence ? undefined : secondary
            }
          }}
          secondary={presence ?? <Highlight text={secondary} query={query} />}
        />
        {end}
      </ListRowButton>
    </ListItem>
  )
}
