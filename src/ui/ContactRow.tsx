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
  onPick?: (contact: Contact) => void
  start?: ReactNode
  end?: ReactNode
  isDetailed?: boolean
  ownUserId?: string
} & ListItemButtonProps & { 'data-testid'?: string }): ReactElement {
  const isDense = useDense()
  const isDetailed = isDetailedAsked && !isDense
  const { ref, state, presence, isOnline } = useRowPresence(
    contact.userId,
    isDense
  )
  const isForeign =
    ownUserId !== undefined && isOnOtherServer(contact.userId, ownUserId)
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

const RowAvatar = memo(PersonAvatar)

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

function DetailedLines({
  contact,
  query,
  isShort
}: {
  contact: Contact
  query: string
  isShort: boolean
}): ReactElement {
  const id =
    isShort && !query.includes(':')
      ? contact.userId.slice(0, contact.userId.indexOf(':'))
      : contact.userId
  return (
    <>
      <Stack component="span">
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

function secondarySlot(
  isOnline: boolean,
  presence: string | null,
  isDetailed: boolean,
  secondary: string,
  isForeign: boolean
): { noWrap: boolean; variant: 'caption'; sx: SxProps; title?: string } {
  const isText = presence !== null && presence !== ''
  return {
    noWrap: !isForeign,
    variant: 'caption',
    sx: {
      fontWeight: 500,
      ...(isForeign && { wordBreak: 'break-all' }),
      ...(isOnline && isText && !isDetailed && { color: 'primary.main' })
    },
    title: isText || isDetailed ? undefined : secondary
  }
}
