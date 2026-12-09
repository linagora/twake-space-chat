import { useQuery } from '@tanstack/react-query'
import { type ReactElement, type ReactNode } from 'react'

import { Link, Lock } from '@linagora/twake-icons'

import { type ParsedPermalink } from '@/domain/permalink'
import { type Room } from '@/domain/room'
import { roomCardAction, type RoomCardAction } from '@/domain/roomLinkCard'
import { type RoomPreview } from '@/domain/roomManagement'
import { RoomLinkCard, RoomLinkMark } from '@/ds/RoomLinkCard/RoomLinkCard'

import { PersonAvatar } from './PersonAvatar'
import { useJoin } from './RoomUnavailable'
import { useChatApp } from './chatAppContext'
import {
  actionOf,
  detailsOf,
  factsOf,
  nameOf,
  type Facts
} from './linkedRoomFacts'
import { roomListQuery, roomPreviewQuery } from './queries'
import { showToast } from './toasts'
import { useI18n } from './useI18n'

/** The picture of the room on the card. */
const AVATAR_SIZE = 40

/** A link of a text that points at a room alone, as written in the text. */
export interface RoomLink {
  href: string
  roomId: string
  /** The servers to join through, named by the link. */
  via: readonly string[]
}

/**
 * The first link of a message that points at a room with no event (a link
 * of Twake Chat, or of matrix.to, to a room id or an address); null when it
 * has none. A link to a message is the card of that message (D827).
 *
 * Used by: MessageItem, once per bubble, on the links it already extracted.
 *
 * @param parseLink - the reader of links of MessageItem (it knows the rooms
 * of the list by their alias)
 */
export function findRoomLink(
  hrefs: readonly string[],
  parseLink: (href: string) => ParsedPermalink | null
): RoomLink | null {
  for (const href of hrefs) {
    const link = parseLink(href)
    if (link?.kind === 'room' && !link.eventId) {
      return { href, roomId: link.roomId, via: link.via }
    }
  }
  return null
}

interface LinkedRoomProps<Link> {
  link: Link
  /** The text of the message, to tell a link alone. */
  text: string
  /** The message is read in an encrypted room (D211). */
  isEncrypted: boolean
  /** Goes to the room, as a click on the link does. */
  onOpen: (roomId: string, eventId: null, via: readonly string[]) => void
  /** The text as the bubble draws it. */
  children: ReactNode
}

/**
 * A message and, when it links a room, the card of that room under the
 * text; the card alone when the text is only the link. Without such a link,
 * or while its summary is asked, the text stays as it is, link included.
 *
 * How it works: without a link it returns its children and runs no hook, so
 * the bubbles of every other message pay nothing; with one it mounts the
 * component that reads the room list and, for a room the reader is not in,
 * asks the summary.
 *
 * Used by: MessageItem.
 */
export function LinkedRoom({
  link,
  ...rest
}: LinkedRoomProps<RoomLink | null>): ReactNode {
  return link ? <LinkedRoomCard link={link} {...rest} /> : rest.children
}

/**
 * What the card needs of a room: the room of the list, else (outside an
 * encrypted room) the summary of the link screen, a query keyed by account,
 * room and servers, asked once per page (`roomPreview` does not follow the
 * sync) and shared by every bubble that links the room. `isReady` is false
 * while the list or the summary is coming, or the summary failed.
 */
function useRoomCardData(
  link: RoomLink,
  isEncrypted: boolean
): {
  room: Room | undefined
  preview: RoomPreview | null | undefined
  isReady: boolean
} {
  const { app, accountKey } = useChatApp()
  // No `select`: the list shares its structure by `keepUnchangedRooms`, which
  // reads a result as a list
  const { data: entries, isSuccess: isListed } = useQuery(
    roomListQuery(app, accountKey)
  )
  const room = entries?.find(entry => entry.room.id === link.roomId)?.room
  // D211: an encrypted room never asks the homeserver about a room unknown.
  // Not before the list is read: until then the room, and whether the
  // reading room is encrypted, are not known.
  const isAsked = isListed && !room && !isEncrypted
  const { data: preview } = useQuery({
    ...roomPreviewQuery(app, accountKey, link.roomId, link.via),
    enabled: isAsked,
    staleTime: Infinity
  })
  return {
    room,
    preview,
    isReady: isListed && (!isAsked || preview !== undefined)
  }
}

/**
 * What a click does: `open` goes to the room (a click on the card, or the
 * button « Open » / « View »); `act` is the button: open, or join / ask
 * through the servers of the link, a toast when it fails, then the room for
 * a join.
 */
function useCardActions({
  link,
  action,
  join,
  onOpen
}: {
  link: RoomLink
  action: RoomCardAction
  join: ReturnType<typeof useJoin>
  onOpen: LinkedRoomProps<RoomLink>['onOpen']
}): { open: (isButton: boolean) => void; act: () => void } {
  const { app } = useChatApp()
  const { t } = useI18n()
  const open = (isButton: boolean): void => {
    app.tracking.trackUiAction({
      name: 'room_link_card_opened',
      roomId: link.roomId,
      input: 'pointer',
      isButton
    })
    onOpen(link.roomId, null, link.via)
  }
  const act = (): void => {
    if (action === 'open' || action === 'view') {
      open(true)
      return
    }
    join.mutate(undefined, {
      onSuccess: result => {
        if (!result.ok) {
          showToast({ message: t('switcher.joinFailed'), isError: true })
        } else if (action === 'join') {
          onOpen(link.roomId, null, link.via)
        }
      }
    })
  }
  return { open, act }
}

/**
 * The asked half: reads the room, and draws its card once it is known; until
 * then the link stays as it is.
 */
function LinkedRoomCard({
  link,
  text,
  isEncrypted,
  onOpen,
  children
}: LinkedRoomProps<RoomLink>): ReactNode {
  const { room, preview, isReady } = useRoomCardData(link, isEncrypted)
  if (!isReady) return children
  const isAlone = text.trim() === link.href
  return (
    <>
      {isAlone ? null : children}
      <ResolvedCard
        link={link}
        room={room}
        preview={preview}
        isEncrypted={isEncrypted}
        isBelowText={!isAlone}
        onOpen={onOpen}
      />
    </>
  )
}

/** The picture of the room, else the neutral mark of a card with no facts. */
function CardPicture({
  facts,
  name,
  action
}: {
  facts: Facts | null
  name: string
  action: RoomCardAction
}): ReactElement {
  return facts ? (
    <PersonAvatar
      name={name}
      mxcUrl={facts.avatarUrl}
      size={AVATAR_SIZE}
      inButton
    />
  ) : (
    <RoomLinkMark icon={action === 'view' ? Link : Lock} />
  )
}

/** The card of a room whose facts are read: its one button, its clicks. */
function ResolvedCard({
  link,
  room,
  preview,
  isEncrypted,
  isBelowText,
  onOpen
}: {
  link: RoomLink
  room: Room | undefined
  preview: RoomPreview | null | undefined
  isEncrypted: boolean
  isBelowText: boolean
  onOpen: LinkedRoomProps<RoomLink>['onOpen']
}): ReactElement {
  const { t } = useI18n()
  const join = useJoin(link.roomId, link.via, preview)
  const action = roomCardAction({
    inList: room !== undefined,
    preview,
    isEncrypted,
    justAsked: join.data?.ok === true && preview?.access === 'approval'
  })
  const { open, act } = useCardActions({ link, action, join, onOpen })
  const facts = factsOf(room, preview)
  const name = nameOf(t, facts, action)
  return (
    <RoomLinkCard
      label={
        facts
          ? t('chat.roomCard.label', { name })
          : t('chat.roomCard.labelNeutral')
      }
      avatar={<CardPicture facts={facts} name={name} action={action} />}
      name={name}
      details={detailsOf(t, facts, action)}
      topic={facts?.topic ?? undefined}
      {...actionOf(t, action)}
      onAction={act}
      isActionDisabled={action === 'asked' || join.isPending}
      onOpen={() => {
        open(false)
      }}
      isBelowText={isBelowText}
    />
  )
}
