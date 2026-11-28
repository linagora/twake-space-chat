import { type ReactElement, type ReactNode, type RefObject } from 'react'

import {
  ListItem,
  ListItemText,
  type ListItemButtonProps,
  type SxProps
} from '@linagora/twake-mui'

import { type PresenceState } from '@/application/ports/Presence'
import { type Contact } from '@/domain/contact'
import { useDense } from '@/ds/Density/Density'
import { Highlight } from '@/ds/Highlight/Highlight'
import { ListRowButton } from '@/ds/ListRow/ListRow'
import { roomAvatarSize } from '@/ds/RoomRow/RoomRow'
import { Stack } from '@/ds/Stack/Stack'
import { capitalisedName } from '@/ds/capitalisedName'
import { rem } from '@/ds/rem'

import { PersonAvatar } from './PersonAvatar'
import { useI18n } from './useI18n'
import { useNearViewport } from './useNearViewport'
import { describePresence, usePresence } from './useStatus'

/**
 * A person as a row: avatar, name, last seen (D179) or the e-mail when the
 * server hides the presence. The one row of the Contacts tab and of the
 * Create flow (D231); `start` is the checkbox of a person picked.
 *
 * The presence is read once per row and only near the view (useRowPresence):
 * a list of 800 people subscribed three times per row and asked the server
 * for every one of them, on screen or not (#1356).
 * Used by: ContactsScreen, ContactSections (the Create flow).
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
  const { ref, state, presence, isOnline } = useRowPresence(
    contact.userId,
    isDense
  )
  const secondary = contact.emails[0] ?? contact.userId
  return (
    <ListItem ref={ref} disablePadding>
      <ListRowButton {...button}>
        {start}
        <PersonAvatar
          name={contact.displayName}
          mxcUrl={contact.avatarUrl}
          size={roomAvatarSize(0, isDense)}
          presence={state}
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
            secondary: secondarySlot(isOnline, presence, isDetailed, secondary)
          }}
          secondary={
            isDetailed ? (
              <DetailedLines contact={contact} query={query} />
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

/**
 * The presence of the person of a row, read once for its text and the dot of
 * its avatar, and only once the row is within a screen of the view
 * (useNearViewport, #1356). Compact keeps the dot and drops the text.
 */
function useRowPresence(
  userId: string,
  isDense: boolean
): {
  ref: RefObject<HTMLLIElement | null>
  state: PresenceState | null
  presence: string | null
  isOnline: boolean
} {
  const { t, lang } = useI18n()
  const [ref, isNear] = useNearViewport<HTMLLIElement>()
  const state = usePresence(isNear ? userId : null)
  return {
    ref,
    state,
    presence: isDense ? null : describePresence(state, t, lang),
    isOnline: state?.isOnline === true
  }
}

/** The Matrix id and the e-mail, each on its own line. */
function DetailedLines({
  contact,
  query
}: {
  contact: Contact
  query: string
}): ReactElement {
  return (
    <>
      {/* One inline element per line: the column of the Stack would put each
          piece of the highlight on its own line */}
      <Stack component="span">
        <span>
          <Highlight text={contact.userId} query={query} isAccent />
        </span>
      </Stack>
      {contact.emails[0] ? (
        <Stack component="span">
          <span>
            <Highlight text={contact.emails[0]} query={query} isAccent />
          </span>
        </Stack>
      ) : null}
    </>
  )
}

/**
 * The line under the name: « Online » in blue, as the « Contact list » of
 * Library Twake; the id and the e-mail stay grey, whoever is online.
 */
function secondarySlot(
  isOnline: boolean,
  presence: string | null,
  isDetailed: boolean,
  secondary: string
): { noWrap: true; variant: 'caption'; sx: SxProps; title?: string } {
  const isText = presence !== null && presence !== ''
  return {
    noWrap: true,
    variant: 'caption',
    sx: {
      fontWeight: 500,
      ...(isOnline && isText && !isDetailed && { color: 'primary.main' })
    },
    // A long address cut by its ellipsis shows whole on hover
    title: isText || isDetailed ? undefined : secondary
  }
}
