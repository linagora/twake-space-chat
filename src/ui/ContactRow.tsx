import { memo, type ReactElement, type ReactNode, type RefObject } from 'react'

import {
  ListItem,
  ListItemText,
  type ListItemButtonProps,
  type SxProps
} from '@linagora/twake-mui'

import { type PresenceState } from '@/application/ports/Presence'
import { type Contact } from '@/domain/contact'
import { isOnOtherServer } from '@/domain/roomManagement'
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
 * Memoised, with the avatar memoised apart: a key typed changes `query`, which
 * redraws the marked names only, never the pictures (#1356). The parent hands
 * a stable `onPick` (taking the contact) rather than a closure per row.
 * Used by: ContactsScreen, ContactSections (the Create flow).
 */
export const ContactRow = memo(function ContactRow({
  contact,
  query,
  onPick,
  start,
  end,
  isDetailed: isDetailedAsked = false,
  ownUserId,
  ...button
}: {
  contact: Contact
  query: string
  /** Opens the person: one handler for the whole list, so rows can be memoised. */
  onPick?: (contact: Contact) => void
  /** Before the avatar: the checkbox of a person picked. */
  start?: ReactNode
  end?: ReactNode
  /** The Matrix id and the e-mail on their own lines (one line in Compact). */
  isDetailed?: boolean
  /** The user: a person of the same server shows `@localpart`, another the whole id. */
  ownUserId?: string
} & ListItemButtonProps & { 'data-testid'?: string }): ReactElement {
  // The sizes of the room list, Comfortable or Compact (D328); Compact
  // keeps one line under the name, as a conversation of the list
  const isDense = useDense()
  const isDetailed = isDetailedAsked && !isDense
  const { ref, state, presence, isOnline } = useRowPresence(
    contact.userId,
    isDense
  )
  const isForeign =
    ownUserId !== undefined && isOnOtherServer(contact.userId, ownUserId)
  // A person of another server always shows the whole id, in Compact too
  const secondary = isForeign
    ? contact.userId
    : (contact.emails[0] ?? contact.userId)
  return (
    <ListItem ref={ref} disablePadding>
      <ListRowButton
        {...button}
        onClick={
          onPick
            ? () => {
                onPick(contact)
              }
            : button.onClick
        }
      >
        {start}
        <RowAvatar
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
            secondary: secondarySlot(
              isOnline,
              presence,
              isDetailed,
              secondary,
              isForeign
            )
          }}
          secondary={
            isDetailed ? (
              <DetailedLines
                contact={contact}
                query={query}
                isShort={ownUserId !== undefined && !isForeign}
              />
            ) : (
              (presence ?? <Highlight text={secondary} query={query} />)
            )
          }
        />
        {end}
      </ListRowButton>
    </ListItem>
  )
})

/** The avatar of a row: its props do not hold the search, so a key leaves it be. */
const RowAvatar = memo(PersonAvatar)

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
  query,
  isShort
}: {
  contact: Contact
  query: string
  /** The own server: `@localpart`, the whole id where the search has a « : ». */
  isShort: boolean
}): ReactElement {
  const id =
    isShort && !query.includes(':')
      ? contact.userId.slice(0, contact.userId.indexOf(':'))
      : contact.userId
  return (
    <>
      {/* One inline element per line: the column of the Stack would put each
          piece of the highlight on its own line */}
      <Stack component="span">
        {/* The whole id stays at hand, on hover and for a screen reader */}
        <span title={contact.userId}>
          <Highlight text={id} query={query} isAccent />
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
  secondary: string,
  isForeign: boolean
): { noWrap: boolean; variant: 'caption'; sx: SxProps; title?: string } {
  const isText = presence !== null && presence !== ''
  return {
    // The server of an id of another server is the point of the « External »
    // tag: that id wraps at any character instead of being cut
    noWrap: !isForeign,
    variant: 'caption',
    sx: {
      fontWeight: 500,
      ...(isForeign && { wordBreak: 'break-all' }),
      ...(isOnline && isText && !isDetailed && { color: 'primary.main' })
    },
    // A long address cut by its ellipsis shows whole on hover
    title: isText || isDetailed ? undefined : secondary
  }
}
