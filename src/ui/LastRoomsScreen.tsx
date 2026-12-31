import { useState, type ReactElement } from 'react'
import { BrowserRouter, useLocation, useNavigate } from 'react-router'

import { Skeleton } from '@linagora/twake-mui'

import { readLastRooms } from '@/app/lastRooms'
import { listFolders } from '@/domain/folders'
import { type LastRooms } from '@/domain/lastRooms'
import { folderView } from '@/domain/roomListView'
import { safeDecode } from '@/domain/safeDecode'
import { AppBar } from '@/ds/AppBar/AppBar'
import { BarPlaceholder } from '@/ds/BarPlaceholder/BarPlaceholder'
import { BottomNav } from '@/ds/BottomNav/BottomNav'
import { CenteredState } from '@/ds/CenteredState/CenteredState'
import { ChatShell } from '@/ds/ChatShell/ChatShell'
import { FilterChips } from '@/ds/FilterChips/FilterChips'
import { LiveStatus } from '@/ds/LiveStatus/LiveStatus'
import { MainColumn } from '@/ds/MainColumn/MainColumn'
import { MessagesSkeleton } from '@/ds/MessagesSkeleton/MessagesSkeleton'
import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { SidebarHeader } from '@/ds/SidebarHeader/SidebarHeader'
import { Stack } from '@/ds/Stack/Stack'

import { BackToList } from './BackToList'
import { LastRoomsList, type LastRoomsOwner } from './LastRoomsList'
import { frameItems, type FrameTab } from './frameItems'
import { folderLabel } from './useFolders'
import { useI18n } from './useI18n'
import { readKeptView } from './useKeptView'

const TAB_PATHS: Record<FrameTab, string> = {
  contacts: '/contacts',
  activity: '/activity',
  chat: '/',
  settings: '/settings'
}

const tabOf = (path: string): FrameTab =>
  (Object.keys(TAB_PATHS) as FrameTab[]).find(
    tab => tab !== 'chat' && path === TAB_PATHS[tab]
  ) ?? 'chat'

function LastList({
  last,
  owner,
  selectedId
}: {
  last: LastRooms
  owner: LastRoomsOwner
  selectedId: string | null
}): ReactElement {
  const { t } = useI18n()
  const navigate = useNavigate()
  // The chips the live list shows before it has read the folders.
  const [folders] = useState(() => listFolders([], []))
  return (
    <>
      <SidebarHeader
        title={t('rooms.heading')}
        search={{
          placeholder: t('rooms.search'),
          value: '',
          componentsProps: { inputBase: { inputProps: { readOnly: true } } }
        }}
      />
      <FilterChips
        scrollLabels={{
          more: t('common.moreFilters'),
          back: t('common.previousFilters')
        }}
        label={t('rooms.views')}
        options={[
          { value: 'all', label: t('rooms.viewAll') },
          ...folders.map(folder => ({
            value: folderView(folder),
            label: folderLabel(folder, t)
          }))
        ]}
        value={last.view}
        onChange={() => null}
      />
      <Stack
        grow
        scroll
        data-testid="last-room-list"
        scrollbarGutter="stable both-edges"
        barOnScroll
      >
        <LastRoomsList
          last={last}
          owner={owner}
          selectedId={selectedId}
          onOpen={roomId => {
            void navigate(`/rooms/${encodeURIComponent(roomId)}`)
          }}
        />
      </Stack>
    </>
  )
}

function OpeningRoom({ name }: { name: string | undefined }): ReactElement {
  const { t } = useI18n()
  return (
    <MainColumn>
      <PaneHeader
        level={1}
        navigation={<BackToList />}
        avatar={
          name === undefined ? (
            <Skeleton variant="circular" width={32} height={32} />
          ) : (
            <NameAvatar name={name} size={32} />
          )
        }
        title={name ?? t('common.loading')}
        titlePlaceholder={
          name === undefined ? <Skeleton variant="text" width={140} /> : null
        }
      />
      <MessagesSkeleton label={t('common.loading')} />
    </MainColumn>
  )
}

/**
 * The app as it was left, while its session starts. What is pressed here is an
 * address: the live screen opens on it.
 */
export function LastRoomsScreen({
  owner,
  label,
  splash
}: {
  owner: LastRoomsOwner
  label: string
  splash: ReactElement
}): ReactElement {
  const [last] = useState(() => {
    const kept = readLastRooms(owner.userId)
    return kept?.view === readKeptView(owner.userId) ? kept : null
  })
  if (!last) return splash
  return (
    <BrowserRouter>
      <LastScreen last={last} owner={owner} label={label} />
    </BrowserRouter>
  )
}

function LastScreen({
  last,
  owner,
  label
}: {
  last: LastRooms
  owner: LastRoomsOwner
  label: string
}): ReactElement {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const segment = /^\/rooms\/([^/]+)/.exec(pathname)?.[1]
  const selectedId = segment === undefined ? null : safeDecode(segment)
  const opening = last.sections
    .flatMap(section => section.rooms)
    .find(room => room.id === selectedId)
  return (
    <ChatShell
      labels={{
        start: t('regions.conversations'),
        main: t('regions.main'),
        end: t('regions.details'),
        bottomBar: t('frame.rail')
      }}
      narrowPane={selectedId === null ? 'start' : 'main'}
      appBar={
        last.isFramed ? (
          <BarPlaceholder />
        ) : (
          <AppBar
            labels={{
              help: t('frame.help'),
              apps: t('frame.apps'),
              appsUnavailable: t('frame.appsUnavailable'),
              account: t('frame.account')
            }}
            avatar={<NameAvatar name={owner.userId} size={32} inButton />}
          />
        )
      }
      banner={<LiveStatus text={label} />}
      bottomBar={
        <BottomNav
          items={frameItems(t, {
            selected: tabOf(pathname),
            onOpen: tab => {
              void navigate(TAB_PATHS[tab])
            }
          })}
        />
      }
      start={<LastList last={last} owner={owner} selectedId={selectedId} />}
      main={
        selectedId === null ? (
          <CenteredState
            image="/images/no-chat-selected.svg"
            text={t('rooms.none')}
          />
        ) : (
          <OpeningRoom key={selectedId} name={opening?.name} />
        )
      }
    />
  )
}
