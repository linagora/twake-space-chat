import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactElement } from 'react'

import { Button, List } from '@linagora/twake-mui'

import { readKeptThumbnail } from '@/app/keptThumbnail'
import { blobSafeMimeType } from '@/domain/attachment'
import {
  capLastRooms,
  type LastRoom,
  type LastRooms,
  type LastRoomSection
} from '@/domain/lastRooms'
import { avatarThumbnailSize, thumbnailMediaUrl } from '@/domain/mediaUrl'
import { AssistantAvatar } from '@/ds/AssistantAvatar/AssistantAvatar'
import { useDense } from '@/ds/Density/Density'
import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'
import { PendingLine } from '@/ds/PendingLine/PendingLine'
import { RoomRow, roomAvatarSize } from '@/ds/RoomRow/RoomRow'
import { SectionTitle } from '@/ds/SectionTitle/SectionTitle'
import { Stack } from '@/ds/Stack/Stack'

import { noteDrawnRooms } from './AdoptedRooms'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'

export interface LastRoomsOwner {
  userId: string
  homeserverUrl: string
}

function KeptAvatar({
  owner: { userId, homeserverUrl },
  mxcUrl,
  name,
  size
}: {
  owner: LastRoomsOwner
  mxcUrl: string
  name: string
  size: number
}): ReactElement {
  const url = thumbnailMediaUrl(
    homeserverUrl,
    mxcUrl,
    avatarThumbnailSize(size),
    'crop'
  )
  const { data } = useQuery({
    queryKey: chatKeys.keptThumbnail(userId, url),
    enabled: url !== null,
    staleTime: Infinity,
    networkMode: 'always',
    queryFn: async () => {
      const kept = url ? await readKeptThumbnail(userId, url) : null
      return kept
        ? URL.createObjectURL(
            new Blob([kept], { type: blobSafeMimeType(kept.type) })
          )
        : null
    }
  })
  return <NameAvatar name={name} size={size} src={data ?? undefined} />
}

function LastAvatar({
  room,
  owner,
  size
}: {
  room: LastRoom
  owner: LastRoomsOwner
  size: number
}): ReactElement {
  const { name, avatarUrl, isPeerGone, isHash } = room
  if (room.isAssistant) return <AssistantAvatar size={size} />
  if (avatarUrl && !isPeerGone) {
    return (
      <KeptAvatar owner={owner} mxcUrl={avatarUrl} name={name} size={size} />
    )
  }
  return (
    <NameAvatar
      name={name}
      size={size}
      ghost={isPeerGone}
      initials={isHash ? '#' : undefined}
    />
  )
}

function LastRow({
  room,
  owner,
  isSelected,
  onOpen
}: {
  room: LastRoom
  owner: LastRoomsOwner
  isSelected: boolean
  onOpen: (roomId: string) => void
}): ReactElement {
  const { t } = useI18n()
  const isDense = useDense()
  const depth = room.depth ?? 0
  return (
    <RoomRow
      data-testid="last-room-row"
      name={room.name}
      depth={depth}
      isDense={isDense}
      kind={room.badge}
      avatar={
        <LastAvatar
          room={room}
          owner={owner}
          size={roomAvatarSize(depth, isDense)}
        />
      }
      encryptedLabel={room.isEncrypted ? t('rooms.encrypted') : undefined}
      assistantLabel={room.hasAssistant ? t('rooms.hasAssistant') : undefined}
      pinnedLabel={room.isPinned ? t('rooms.pinned') : undefined}
      mutedLabel={room.mutedLabel}
      summary={
        room.roomCount === undefined
          ? undefined
          : { text: t('rooms.spaceRooms', { smart_count: room.roomCount }) }
      }
      participants={
        room.isBare || room.roomCount !== undefined ? undefined : (
          <PendingLine isDense={isDense} />
        )
      }
      unreadCount={0}
      hasMention={false}
      unreadLabel=""
      isSelected={isSelected}
      onOpen={() => {
        onOpen(room.id)
      }}
    />
  )
}

function LastSection({
  section,
  children
}: {
  section: LastRoomSection
  children: ReactElement[]
}): ReactElement {
  const { t } = useI18n()
  const { title, isOpen, hasMore } = section
  if (title === undefined) return <List disablePadding>{children}</List>
  return (
    <>
      <SectionTitle
        expander={
          isOpen === undefined ? undefined : { isOpen, onToggle: () => null }
        }
      >
        {title}
      </SectionTitle>
      {isOpen === false ? null : <List dense>{children}</List>}
      {hasMore ? (
        <Stack paddingX={1} align="start">
          <Button size="small" disabled data-testid="last-rooms-more">
            {t('roomLine.showMore')}
          </Button>
        </Stack>
      ) : null}
    </>
  )
}

const LEAST_ROW_HEIGHT = 44
// The bar, the title, the search and the chips above the list: 215 px.
const HEADER_ROWS = 4

// The start of the session shares this thread: a row below the window is not
// worth the time it takes from it, unless it is the room on screen.
function rowsToDraw(last: LastRooms, selectedId: string | null): number {
  const selected = last.sections
    .flatMap(section => section.rooms)
    .findIndex(room => room.id === selectedId)
  return Math.max(
    Math.ceil(window.innerHeight / LEAST_ROW_HEIGHT) - HEADER_ROWS,
    selected + 1
  )
}

export function LastRoomsList({
  last,
  owner,
  selectedId,
  onOpen
}: {
  last: LastRooms
  owner: LastRoomsOwner
  selectedId: string | null
  onOpen: (roomId: string) => void
}): ReactElement {
  const [shown] = useState(() =>
    capLastRooms(last, rowsToDraw(last, selectedId))
  )
  const list = useRef<HTMLDivElement>(null)
  // Where the live list scrolls by itself: the swap then moves nothing.
  useEffect(() => {
    list.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest' })
  }, [])
  useEffect(() => {
    if (list.current) noteDrawnRooms(owner.userId, shown, list.current)
  }, [owner.userId, shown])
  return (
    <div ref={list}>
      {shown.sections.map((section, index) => (
        <LastSection key={index} section={section}>
          {section.rooms.map(room => (
            <LastRow
              key={room.id}
              room={room}
              owner={owner}
              isSelected={room.id === selectedId}
              onOpen={onOpen}
            />
          ))}
        </LastSection>
      ))}
    </div>
  )
}
