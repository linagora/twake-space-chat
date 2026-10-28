import { type ReactElement, type ReactNode } from 'react'

import {
  ListItem,
  ListItemText,
  type ListItemButtonProps
} from '@linagora/twake-mui'

import { type Contact } from '@/domain/contact'
import { useDense } from '@/ds/Density/Density'
import { Highlight } from '@/ds/Highlight/Highlight'
import { ListRowButton } from '@/ds/ListRow/ListRow'
import { roomAvatarSize } from '@/ds/RoomRow/RoomRow'
import { Stack } from '@/ds/Stack/Stack'
import { capitalisedName } from '@/ds/capitalisedName'
import { rem } from '@/ds/rem'

import { PersonAvatar } from './PersonAvatar'
import { usePresence, usePresenceText } from './useStatus'

/**
 * A person as a row: avatar, name, last seen (D179) or the e-mail when the
 * server hides the presence. The one row of the Contacts tab and of the
 * Create flow (D231); `start` is the checkbox of a person picked.
 */
export function ContactRow({
  contact,
  query,
  start,
  end,
  isDetailed: isDetailedAsked = false,
  ...button
}: {
  contact: Contact
  query: string
  /** Before the avatar: the checkbox of a person picked. */
  start?: ReactNode
  end?: ReactNode
  /** The Matrix id and the e-mail on their own lines (one line in Compact). */
  isDetailed?: boolean
} & ListItemButtonProps & { 'data-testid'?: string }): ReactElement {
  // The sizes of the room list, Comfortable or Compact (D328); Compact
  // keeps one line under the name, as a conversation of the list
  const isDense = useDense()
  const isDetailed = isDetailedAsked && !isDense
  const presenceText = usePresenceText(contact.userId)
  // Compact keeps the dot of the avatar and drops the text
  const presence = isDense ? null : presenceText
  const isOnline = usePresence(contact.userId)?.isOnline === true
  const secondary = contact.emails[0] ?? contact.userId
  return (
    <ListItem disablePadding>
      <ListRowButton {...button}>
        {start}
        <PersonAvatar
          name={contact.displayName}
          mxcUrl={contact.avatarUrl}
          size={roomAvatarSize(0, isDense)}
          presenceOf={contact.userId}
        />
        <ListItemText
          // The name as in the room list; under it, in the secondary colour
          primary={
            <Highlight
              text={contact.displayName}
              query={query}
              isAccent={isDetailed}
            />
          }
          slotProps={{
            primary: {
              className: capitalisedName(contact.displayName),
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
              // « Online » in blue, as the « Contact list » of Library Twake;
              // the id and the e-mail stay grey, whoever is online
              sx: {
                fontWeight: 500,
                ...(isOnline &&
                  presence &&
                  !isDetailed && { color: 'primary.main' })
              },
              // A long address cut by its ellipsis shows whole on hover
              title: presence || isDetailed ? undefined : secondary
            }
          }}
          secondary={
            isDetailed ? (
              <>
                {/* One inline element per line: the column of the Stack would
                    put each piece of the highlight on its own line */}
                <Stack component="span">
                  <span>
                    <Highlight text={contact.userId} query={query} isAccent />
                  </span>
                </Stack>
                {contact.emails[0] ? (
                  <Stack component="span">
                    <span>
                      <Highlight
                        text={contact.emails[0]}
                        query={query}
                        isAccent
                      />
                    </span>
                  </Stack>
                ) : null}
              </>
            ) : (
              (presence ?? <Highlight text={secondary} query={query} />)
            )
          }
        />
        {end}
      </ListRowButton>
    </ListItem>
  )
}
