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

const AVATAR_SIZE = 40

export interface RoomLink {
  href: string
  roomId: string
  via: readonly string[]
}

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
  text: string
  isEncrypted: boolean
  onOpen: (roomId: string, eventId: null, via: readonly string[]) => void
  children: ReactNode
}

export function LinkedRoom({
  link,
  ...rest
}: LinkedRoomProps<RoomLink | null>): ReactNode {
  return link ? <LinkedRoomCard link={link} {...rest} /> : rest.children
}

function useRoomCardData(
  link: RoomLink,
  isEncrypted: boolean
): {
  room: Room | undefined
  preview: RoomPreview | null | undefined
  isReady: boolean
} {
  const { app, accountKey } = useChatApp()
  const { data: entries, isSuccess: isListed } = useQuery(
    roomListQuery(app, accountKey)
  )
  const room = entries?.find(entry => entry.room.id === link.roomId)?.room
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
