import { useQuery } from '@tanstack/react-query'
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactElement
} from 'react'
import {
  Route,
  Routes,
  useLocation,
  useMatch,
  useNavigate,
  useParams,
  useSearchParams,
  type SetURLSearchParams
} from 'react-router'

import { NewVersionDialog } from '@linagora/twake-react-new-version'

import { BUILD_ID } from '@/app/config'
import { isSpaceEmbed } from '@/app/embedSignIn'
import { assignPage } from '@/app/navigatePage'
import { type InputMethod } from '@/application/analytics/events'
import { EVERYONE_MENTION } from '@/domain/mention'
import { releaseNotesTarget } from '@/domain/releaseNotes'
import { findSpaceGeneral } from '@/domain/room'
import { roomIdOfRoute } from '@/domain/roomRoute'
import { safeDecode } from '@/domain/safeDecode'
import { CenteredState } from '@/ds/CenteredState/CenteredState'
import { ChatShell, type ShellPane } from '@/ds/ChatShell/ChatShell'
import { KeptPage } from '@/ds/DetailPage/DetailPage'
import { FloatingWindowStack } from '@/ds/FloatingWindow/FloatingWindow'
import { MainColumn } from '@/ds/MainColumn/MainColumn'

import { ActivityScreen } from './ActivityScreen'
import { AnalyticsConsentBar, PageViews } from './AnalyticsConsentBar'
import { FramedShell, RoomShell } from './AppFrame'
import { AssistantQuestionHost } from './AssistantQuestionHost'
import { ChatPane } from './ChatPane'
import { ContactsList, ContactsScreen } from './ContactsScreen'
import { DeletedChatNotice } from './DeletedChatNotice'
import { DeviceVerificationDialog } from './DeviceVerificationDialog'
import { EmbedBadges } from './EmbedBadges'
import { EmbedHistory } from './EmbedHistory'
import { EmbedNotifications } from './EmbedNotifications'
import { InfoPanel } from './InfoPanel'
import { MailComposeHost } from './MailCompose'
import { NotificationPrompt } from './NotificationPrompt'
import { NotificationsWatcher } from './NotificationsWatcher'
import { ProfilePanel } from './ProfilePanel'
import { RoomList } from './RoomList'
import { SecurityBanner } from './SecurityBanner'
import { ThreadPanel } from './ThreadPanel'
import { CallDeclinedNotice } from './calls/CallDeclinedNotice'
import { CallFailedNotice } from './calls/CallFailedNotice'
import { CallFrameHost } from './calls/CallFrameHost'
import { EmbedCall } from './calls/EmbedCall'
import { IncomingCallBanner } from './calls/IncomingCallBanner'
import { useIsCallInRoom } from './calls/callPlacement'
import { useCallRoomId } from './calls/useCall'
import { useChatApp } from './chatAppContext'
import { asCreateKind } from './createPath'
import { focusMessage } from './focusMessage'
import { isForumRoom } from './forum/forumRooms'
import { useForumPost } from './forum/useForumPost'
import {
  AssistantPanel,
  CreatePage,
  CreateRoomScreen,
  CreateRoomView,
  FolderPage,
  ForumPostPane,
  prefetchPanels
} from './lazyPanels'
import { orLoadFailed } from './panel'
import { roomListQuery, unreadThreadsQuery } from './queries'
import { markRoomOpenStart } from './roomOpenTiming'
import { useScheduledView } from './scheduledRoute'
import { useFolders } from './useFolders'
import { useI18n } from './useI18n'
import {
  askedPanelOf,
  useInfoPanel,
  type AssistantRequest,
  type InfoPanelView
} from './useInfoPanel'
import { useMyAssistantRoomId } from './useMyBot'
import { useOpenThreadKey, useRoomsScreenKeys } from './useShortcutKeys'

const SettingsScreen = lazy(
  orLoadFailed<object>(() =>
    import('./SettingsScreen').then(module => ({
      default: module.SettingsScreen
    }))
  )
)
const embedEntry = isSpaceEmbed()
  ? window.location.pathname + window.location.search
  : null

function useShellLabels(): { start: string; main: string; end: string } {
  const { t } = useI18n()
  return {
    start: t('regions.conversations'),
    main: t('regions.main'),
    end: t('regions.details')
  }
}

const MAX_THREAD_WINDOWS = 3

const NEW_VERSION_IMAGE = '/images/mascot-new-version.png'
const NEW_VERSION_IMAGE_BACKGROUND =
  'color-mix(in srgb, #ff6ec7 18%, transparent)'

interface OpenThread {
  roomId: string
  threadId: string
  isExpanded?: boolean
  isFolded?: boolean
  isAuto?: boolean
}

const threadKey = (thread: { roomId: string; threadId: string }): string =>
  `${thread.roomId}:${thread.threadId}`

const sameThread =
  (a: { roomId: string; threadId: string }) =>
  (b: { roomId: string; threadId: string }): boolean =>
    threadKey(a) === threadKey(b)

function withUnreadWindows(
  open: OpenThread[],
  grown: readonly { roomId: string; threadId: string }[]
): OpenThread[] {
  const fresh = grown
    .filter(unread => !open.some(sameThread(unread)))
    .map(({ roomId, threadId }) => ({
      roomId,
      threadId,
      isFolded: true,
      isAuto: true
    }))
  const next = [...fresh, ...open]
  while (next.length > MAX_THREAD_WINDOWS) {
    const goes = next.findLastIndex(other => other.isAuto)
    if (goes < 0) break
    next.splice(goes, 1)
  }
  return next.length === open.length && next.every((t, i) => t === open[i])
    ? open
    : next
}

interface ExpandedThread {
  thread: OpenThread
  view: ReactElement
  onCollapse: () => void
}

function useShownRoomId(routeId: string, isEmbedded: boolean): string {
  const { app, accountKey } = useChatApp()
  const isAlias = routeId.startsWith('#')
  const { data: rooms } = useQuery({
    ...roomListQuery(app, accountKey),
    enabled: isEmbedded || isAlias
  })
  const listed = (rooms ?? []).map(({ room }) => room)
  const shownId = roomIdOfRoute(routeId, listed)
  if (!isEmbedded) return shownId
  return findSpaceGeneral(listed, shownId)?.id ?? shownId
}

function useRoomOnScreen(isEmbedded: boolean): {
  id: string
  isAwayFromFrame: boolean
} {
  const { roomId = '' } = useParams()
  const frameId = useShownRoomId(safeDecode(roomId) ?? '', isEmbedded)
  const callRoomId = useCallRoomId()
  const id = isEmbedded && callRoomId !== null ? callRoomId : frameId
  markRoomOpenStart(id)
  return { id, isAwayFromFrame: id !== frameId }
}

function useRoomRouteViews(): {
  createKind: string | null
  tab: 'contacts' | 'activity' | null
} {
  const createMatch = useMatch('/rooms/:roomId/new/*')
  const isContactsTab = useMatch('/rooms/:roomId/contacts') !== null
  const isActivityTab = useMatch('/rooms/:roomId/activity') !== null
  return {
    createKind:
      createMatch === null
        ? null
        : (createMatch.params['*']?.split('/')[0] ?? ''),
    tab: isContactsTab ? 'contacts' : isActivityTab ? 'activity' : null
  }
}

function useListFold(id: string): {
  isListFolded: boolean
  toggleList: () => void
} {
  const { app } = useChatApp()
  const isInCall = useIsCallInRoom(id)
  const callRoomId = useCallRoomId()
  const [foldChoice, setFoldChoice] = useState<{
    call: string | null
    isInCall: boolean
    isFolded: boolean
  } | null>(null)
  const choice = foldChoice?.call === callRoomId ? foldChoice : null
  const isStale = id === '' || (choice === null && foldChoice?.call !== null)
  if (foldChoice !== null && isStale) setFoldChoice(null)
  const isListFolded =
    choice?.isInCall === isInCall ? choice.isFolded : isInCall
  const toggleList = (): void => {
    app.tracking.trackUiAction({
      name: 'room_list_folded',
      roomId: id,
      isFolded: !isListFolded,
      input: 'pointer'
    })
    setFoldChoice({ call: callRoomId, isInCall, isFolded: !isListFolded })
  }
  return { isListFolded, toggleList }
}

function useProfilePanel(
  id: string,
  searchParams: URLSearchParams,
  setSearchParams: SetURLSearchParams
): {
  profileId: string | null
  openProfile: (
    userId: string,
    source: 'author' | 'mention' | 'warning' | 'header_menu'
  ) => void
  closeProfile: () => void
} {
  const { app } = useChatApp()
  const openProfile = useCallback(
    (
      userId: string,
      source: 'author' | 'mention' | 'warning' | 'header_menu'
    ): void => {
      if (userId === EVERYONE_MENTION.userId) {
        app.tracking.trackUiAction({
          name: 'info_panel_toggled',
          roomId: id,
          isOpen: true,
          input: 'pointer'
        })
        setSearchParams({ info: '1' })
        return
      }
      app.profile.trackProfileOpened(id, source, 'pointer')
      setSearchParams({ user: userId })
    },
    [app, id, setSearchParams]
  )
  const closeProfile = (): void => {
    setSearchParams(params => {
      params.delete('user')
      params.delete('event')
      params.delete('q')
      return params
    })
  }
  return {
    profileId: searchParams.get('user'),
    openProfile,
    closeProfile
  }
}

function useRoomThreads(
  id: string,
  isCreate: boolean,
  searchParams: URLSearchParams,
  setSearchParams: SetURLSearchParams,
  { onThread, expandedThread, onRoomShown }: RoomScreenProps
): {
  openThread: (threadId: string, input?: InputMethod, eventId?: string) => void
  shownThread: ExpandedThread | null
  focusEventId: string | null
} {
  const { app } = useChatApp()
  const threadId = searchParams.get('thread')
  const openThread = useCallback(
    (
      nextThreadId: string,
      input: InputMethod = 'pointer',
      eventId?: string
    ): void => {
      app.threads.trackThreadOpened(id, input)
      onThread({ roomId: id, threadId: nextThreadId })
      setSearchParams({
        thread: nextThreadId,
        ...(eventId ? { event: eventId } : {})
      })
    },
    [app, id, onThread, setSearchParams]
  )
  useOpenThreadKey(id, openThread)
  const openThreadWindow = useEffectEvent((nextThreadId: string) => {
    onThread({ roomId: id, threadId: nextThreadId })
  })
  useEffect(() => {
    if (threadId) openThreadWindow(threadId)
  }, [threadId])
  const shownThread =
    expandedThread?.thread.roomId === id && !isCreate ? expandedThread : null
  useEffect(() => {
    onRoomShown(isCreate || id === '' ? null : id)
    return () => {
      onRoomShown(null)
    }
  }, [id, isCreate, onRoomShown])
  const collapseThreadOfAnotherRoom = useEffectEvent(() => {
    if (expandedThread && !shownThread) expandedThread.onCollapse()
  })
  // On leaving only: a thread expanded from another room is on its way to its room.
  useEffect(() => {
    collapseThreadOfAnotherRoom()
  }, [id, isCreate])
  return {
    openThread,
    shownThread,
    focusEventId: threadId ? null : searchParams.get('event')
  }
}

function useForgetAddressOnCallSwitch(
  isAwayFromFrame: boolean,
  setSearchParams: SetURLSearchParams
): void {
  const wasAwayFromFrame = useRef(isAwayFromFrame)
  useEffect(() => {
    if (wasAwayFromFrame.current === isAwayFromFrame) return
    wasAwayFromFrame.current = isAwayFromFrame
    setSearchParams(
      params => {
        params.delete('thread')
        params.delete('user')
        params.delete('event')
        return params
      },
      { replace: true }
    )
  }, [isAwayFromFrame, setSearchParams])
}

function narrowPaneOf(
  tab: string | null,
  isCreate: boolean,
  isSideOpen: boolean
): ShellPane {
  if (tab) return 'start'
  if (isCreate) return 'main'
  return isSideOpen ? 'end' : 'main'
}

function listPane(
  isEmbedded: boolean,
  tab: 'contacts' | 'activity' | null
): ReactElement | undefined {
  if (isEmbedded) return undefined
  if (tab === 'contacts') return <ContactsList />
  if (tab === 'activity') return <ActivityScreen />
  return <RoomList />
}

function inPlaceOfChat(
  createKind: string | null,
  shownThread: ExpandedThread | null,
  scheduled: ReactElement | null
): ReactElement | null {
  if (createKind !== null)
    return (
      <MainColumn>
        {createKind ? (
          <CreateRoomView key={createKind} kind={asCreateKind(createKind)} />
        ) : (
          <CreatePage />
        )}
      </MainColumn>
    )
  if (scheduled) return <MainColumn>{scheduled}</MainColumn>
  if (shownThread) return <MainColumn>{shownThread.view}</MainColumn>
  return null
}

function sidePane({
  id,
  isEmbedded,
  infoPanel,
  assistant,
  closeInfo,
  profileId,
  closeProfile
}: {
  id: string
  isEmbedded: boolean
  infoPanel: InfoPanelView
  assistant: AssistantRequest | null
  closeInfo: () => void
  profileId: string | null
  closeProfile: () => void
}): ReactElement | undefined {
  const isInfoOpen = infoPanel !== 'closed' && infoPanel !== 'assistant'
  if (!profileId && infoPanel === 'closed') return undefined
  return (
    <>
      {isInfoOpen ? (
        <KeptPage isHidden={profileId !== null}>
          <InfoPanel
            key={`${id}:${infoPanel}`}
            roomId={id}
            isSide={isEmbedded}
            startsSearching={infoPanel === 'search'}
            startsWithPins={infoPanel === 'pins'}
            onClose={closeInfo}
          />
        </KeptPage>
      ) : null}
      {assistant ? (
        <KeptPage isHidden={profileId !== null}>
          <AssistantPanel
            key={`${id}:${assistant.threadId ?? ''}:${assistant.period?.label ?? ''}`}
            roomId={id}
            threadId={assistant.threadId}
            newSinceId={assistant.newSinceId}
            period={assistant.period}
            onClose={closeInfo}
          />
        </KeptPage>
      ) : null}
      {profileId ? (
        <ProfilePanel
          key={profileId}
          roomId={id}
          userId={profileId}
          onClose={closeProfile}
        />
      ) : null}
    </>
  )
}

function endCloser(
  profile: { profileId: string | null; closeProfile: () => void },
  forum: { postId: string | null; closePost: () => void },
  closeInfo: () => void
): () => void {
  if (profile.profileId) return profile.closeProfile
  return forum.postId ? forum.closePost : closeInfo
}

function forumPostPane(
  roomId: string,
  { postId, closePost }: { postId: string | null; closePost: () => void }
): ReactElement | undefined {
  return postId ? (
    <ForumPostPane
      key={postId}
      roomId={roomId}
      postId={postId}
      onClose={closePost}
    />
  ) : undefined
}

interface RoomScreenProps {
  isHome?: boolean
  isEmbedded?: boolean
  intentActions?: ReactElement
  onThread: (thread: OpenThread) => void
  expandedThread: ExpandedThread | null
  onRoomShown: (roomId: string | null) => void
}

function shellForRoom(
  isEmbedded: boolean,
  isIntentRoom: boolean
): typeof ChatShell {
  if (isEmbedded) return ChatShell
  return isIntentRoom ? RoomShell : FramedShell
}

const NO_PARAMS = new URLSearchParams()
const HOME_PANES = {
  narrowPane: 'start',
  banner: <SecurityBanner />,
  start: <RoomList />,
  main: <NoRoomChosen />
} as const

function useRoomParams(isHome: boolean): [URLSearchParams, SetURLSearchParams] {
  const [params, setParams] = useSearchParams()
  return [isHome ? NO_PARAMS : params, setParams]
}

// The home and a room are one component: with two, React would throw the room
// list away and draw it all again when the first room opens.
function RoomScreen(props: RoomScreenProps): ReactElement {
  const { isHome = false, isEmbedded = false } = props
  const { id, isAwayFromFrame } = useRoomOnScreen(isEmbedded)
  const [searchParams, setSearchParams] = useRoomParams(isHome)
  const info = useInfoPanel(id, askedPanelOf(searchParams), setSearchParams)
  const labels = useShellLabels()
  const { createKind, tab } = useRoomRouteViews()
  const { isListFolded, toggleList } = useListFold(id)
  const profile = useProfilePanel(id, searchParams, setSearchParams)
  const { openThread, shownThread, focusEventId } = useRoomThreads(
    id,
    createKind !== null,
    searchParams,
    setSearchParams,
    props
  )
  const forum = useForumPost(id, searchParams, setSearchParams)
  useForgetAddressOnCallSwitch(isAwayFromFrame, setSearchParams)
  const scheduled = useScheduledView(id)
  const closeInfo = info.close
  const openPost: typeof openThread = (threadId, input, eventId) => {
    info.setInfoPanel('closed')
    openThread(threadId, input, eventId)
  }
  const isIntentRoom = props.intentActions !== undefined
  const isRoomOnly = isEmbedded || isIntentRoom
  const Shell = shellForRoom(isEmbedded, isIntentRoom)
  if (isHome) return <Shell labels={labels} {...HOME_PANES} />
  return (
    <Shell
      labels={labels}
      narrowPane={narrowPaneOf(
        tab,
        createKind !== null,
        [profile.profileId, info.isSideOpen, forum.postId].some(Boolean)
      )}
      isStartFolded={isListFolded}
      onEndClose={endCloser(profile, forum, closeInfo)}
      banner={<SecurityBanner />}
      start={listPane(isRoomOnly, tab)}
      main={
        inPlaceOfChat(createKind, shownThread, scheduled) ?? (
          <ChatPane
            key={id}
            roomId={id}
            isEmbedded={isEmbedded}
            isAwayFromFrame={isAwayFromFrame}
            isInfoOpen={info.isInfoOpen}
            onToggleInfo={() => {
              if (forum.postId) forum.closePost()
              info.toggleInfo()
            }}
            isAssistantOpen={info.infoPanel === 'assistant'}
            onToggleAssistant={info.toggleAssistant}
            onOpenAssistant={info.openAssistant}
            onSearch={() => {
              info.setInfoPanel('search')
            }}
            onShowPins={() => {
              info.setInfoPanel('pins')
            }}
            onOpenThread={forum.isForum ? openPost : openThread}
            openPostId={forum.postId}
            onOpenProfile={profile.openProfile}
            focusEventId={focusEventId}
            isListFolded={isListFolded}
            onToggleList={toggleList}
            intentActions={props.intentActions}
          />
        )
      }
      end={
        createKind !== null
          ? undefined
          : (forumPostPane(id, forum) ??
            sidePane({
              id,
              isEmbedded,
              infoPanel: info.infoPanel,
              assistant: info.assistant,
              closeInfo,
              profileId: profile.profileId,
              closeProfile: profile.closeProfile
            }))
      }
    />
  )
}

function frameRoomOf(path: string): string {
  const id = /^\/embed\/rooms\/([^/?#]+)/.exec(path)?.[1] ?? ''
  return safeDecode(id) ?? id
}

function useIsOutsideFrame(
  isInEmbed: boolean,
  embedPath: string
): (roomId: string) => boolean {
  const frameRoom = frameRoomOf(embedPath)
  const shownRoom = useShownRoomId(frameRoom, true)
  return roomId => isInEmbed && roomId !== frameRoom && roomId !== shownRoom
}

function StayInFrame({ back }: { back: string }): null {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const frameRoom = frameRoomOf(back)
  const shownRoom = useShownRoomId(frameRoom, true)
  useEffect(() => {
    const target = /^\/rooms\/([^/]+)/.exec(pathname)?.[1]
    const targetId = target === undefined ? null : safeDecode(target)
    if (targetId !== null && targetId !== frameRoom && targetId !== shownRoom) {
      window.open(pathname + search, '_blank', 'noopener')
      void navigate(back, { replace: true })
      return
    }
    const to =
      targetId !== null
        ? `/embed/rooms/${encodeURIComponent(frameRoom)}${search}`
        : pathname.startsWith('/new/')
          ? `/embed${pathname}${search}`
          : back
    void navigate(to, { replace: true })
  }, [pathname, search, back, frameRoom, shownRoom, navigate])
  return null
}

function NoRoomChosen(): ReactElement {
  const { t } = useI18n()
  return (
    <CenteredState
      image="/images/no-chat-selected.svg"
      text={t('rooms.none')}
    />
  )
}

function ActivityRoute(): ReactElement {
  const labels = useShellLabels()
  return (
    <FramedShell
      labels={labels}
      narrowPane="start"
      banner={<SecurityBanner />}
      start={<ActivityScreen />}
      main={<NoRoomChosen />}
    />
  )
}

function EmbedRoomRoute(room: RoomScreenProps): ReactElement {
  const { roomId } = useParams()
  const [searchParams] = useSearchParams()
  const kind = searchParams.get('create')
  const labels = useShellLabels()
  if (kind !== null && roomId !== undefined)
    return <CreateRoomScreen labels={labels} kind={kind} parentId={roomId} />
  return <RoomScreen {...room} isEmbedded />
}

function CreateRoute(): ReactElement {
  return <CreateRoomScreen labels={useShellLabels()} />
}

function CreateHubRoute(): ReactElement {
  return (
    <FramedShell
      labels={useShellLabels()}
      narrowPane="main"
      banner={<SecurityBanner />}
      start={<RoomList />}
      main={
        <MainColumn>
          <CreatePage />
        </MainColumn>
      }
    />
  )
}

function FolderRoute(): ReactElement {
  const { app, accountKey } = useChatApp()
  const { name, builtin } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const assistantRoomId = useMyAssistantRoomId()
  const from = (location.state as { from?: string } | null)?.from ?? '/'
  const created = useRef<string | null>(null)
  const { data: entries } = useQuery(roomListQuery(app, accountKey))
  const { folders, isRead } = useFolders()
  const builtinFolder = folders.find(
    folder => folder.builtin !== undefined && folder.builtin === builtin
  )?.builtin
  return (
    <FramedShell
      labels={useShellLabels()}
      narrowPane="main"
      banner={<SecurityBanner />}
      start={<RoomList />}
      main={
        <MainColumn>
          {entries && isRead && (builtin === undefined || builtinFolder) ? (
            <FolderPage
              key={builtin ?? name ?? ''}
              entries={entries.filter(
                entry => entry.room.id !== assistantRoomId
              )}
              folders={folders}
              editing={name}
              builtin={builtinFolder}
              onCreated={folder => {
                created.current = folder
              }}
              onClose={() => {
                void navigate(from, {
                  replace: true,
                  state: created.current
                    ? { folderCreated: created.current }
                    : null
                })
              }}
            />
          ) : null}
        </MainColumn>
      }
    />
  )
}

function releaseNotesReload(
  room: string | null | undefined,
  isInEmbed: boolean
): (() => void) | undefined {
  if (!room || isInEmbed) return undefined
  return () => {
    assignPage(releaseNotesTarget(room, window.location.origin))
  }
}

function IntentRoomRoute({
  isOutsideRoom,
  ...room
}: RoomScreenProps & { isOutsideRoom: boolean }): ReactElement | null {
  if (isOutsideRoom) return null
  return (
    <Routes>
      <Route path="/rooms/:roomId" element={<RoomScreen {...room} />} />
    </Routes>
  )
}

function RoomNotices({
  isInEmbed,
  intentRoomId
}: {
  isInEmbed: boolean
  intentRoomId: string | undefined
}): ReactElement {
  if (isInEmbed) {
    return (
      <>
        <EmbedCall />
        <EmbedNotifications />
        <AssistantQuestionHost isEmbedded />
      </>
    )
  }
  return (
    <>
      {!intentRoomId && (
        <>
          <NotificationsWatcher />
          <NotificationPrompt />
          <AssistantQuestionHost />
        </>
      )}
      <IncomingCallBanner onlyRoomId={intentRoomId} />
      <CallDeclinedNotice />
      <CallFailedNotice />
    </>
  )
}

export function RoomsScreen({
  intentRoom
}: {
  intentRoom?: { roomId: string; actions: ReactElement; isOutsideRoom: boolean }
} = {}): ReactElement {
  const location = useLocation()
  const isPathEmbedded = isSpaceEmbed(location.pathname)
  const isInEmbed = embedEntry !== null || isPathEmbedded
  const lastEmbedPath = useRef(embedEntry ?? '/')
  useEffect(() => {
    if (isPathEmbedded) {
      lastEmbedPath.current = location.pathname + location.search
    }
  }, [isPathEmbedded, location.pathname, location.search])
  const { app, accountKey, releaseNotesRoom } = useChatApp()
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  const { lang } = useI18n()
  useEffect(() => prefetchPanels(lang), [lang])
  const navigate = useNavigate()
  const [, setSearchParams] = useSearchParams()
  const intentRoomId = intentRoom?.roomId
  const [threads, setThreads] = useState<OpenThread[]>([])
  const openThread = useCallback((thread: OpenThread): void => {
    setThreads(open =>
      open.some(sameThread(thread))
        ? open.map(other =>
            sameThread(thread)(other) && other.isFolded
              ? { ...other, isFolded: false, isAuto: false }
              : other
          )
        : [thread, ...open].slice(0, MAX_THREAD_WINDOWS)
    )
  }, [])
  const toggleFolded = useCallback((thread: OpenThread): void => {
    setThreads(open =>
      open.map(other =>
        sameThread(thread)(other)
          ? { ...other, isFolded: !other.isFolded, isAuto: false }
          : other
      )
    )
  }, [])
  const { data: unreadThreads } = useQuery(unreadThreadsQuery(app, accountKey))
  const seenCounts = useRef(new Map<string, number>())
  useEffect(() => {
    if (!unreadThreads) return
    const seen = seenCounts.current
    const grown = unreadThreads.filter(
      unread =>
        (!intentRoomId || unread.roomId === intentRoomId) &&
        unread.unreadCount > (seen.get(threadKey(unread)) ?? 0)
    )
    seenCounts.current = new Map(
      unreadThreads.map(unread => [threadKey(unread), unread.unreadCount])
    )
    if (grown.length === 0) return
    setThreads(open => withUnreadWindows(open, grown))
  }, [intentRoomId, unreadThreads])
  const setExpanded = useCallback((thread: OpenThread | null): void => {
    setThreads(open =>
      open.map(other => ({ ...other, isExpanded: other === thread }))
    )
  }, [])
  const closeThread = (thread: OpenThread): void => {
    setThreads(open => open.filter(other => other !== thread))
    setTimeout(() => {
      const active = document.activeElement
      if (active === null || active === document.body || !active.isConnected)
        focusMessage(thread.threadId)
    })
    setSearchParams(params => {
      if (params.get('thread') === thread.threadId) {
        params.delete('thread')
        params.delete('event')
      }
      return params
    })
  }
  useRoomsScreenKeys(threads, closeThread)
  const openMessage = (
    roomId: string,
    eventId: string,
    inThreadId?: string
  ): void => {
    const thread = inThreadId ? `thread=${encodeURIComponent(inThreadId)}&` : ''
    void navigate(
      `/rooms/${encodeURIComponent(roomId)}?${thread}event=${encodeURIComponent(eventId)}`
    )
  }
  const goToMessage: typeof openMessage = (roomId, eventId, inThreadId) => {
    setExpanded(null)
    openMessage(roomId, eventId, inThreadId)
  }
  const roomShown = useRef<string | null>(null)
  const showRoom = useCallback((roomId: string | null): void => {
    roomShown.current = roomId
  }, [])
  const isOutsideFrame = useIsOutsideFrame(isInEmbed, lastEmbedPath.current)
  // The tab opened for a room outside the frame has no window of the thread.
  const expand = (thread: OpenThread): void => {
    setExpanded(thread)
    if (thread.roomId === roomShown.current) return
    openMessage(
      thread.roomId,
      thread.threadId,
      isOutsideFrame(thread.roomId) ? thread.threadId : undefined
    )
  }
  const renderThread = (thread: OpenThread): ReactElement => (
    <ThreadPanel
      key={`${thread.roomId}:${thread.threadId}`}
      roomId={thread.roomId}
      threadId={thread.threadId}
      isFolded={thread.isFolded}
      unreadCount={
        unreadThreads?.find(
          unread =>
            unread.roomId === thread.roomId &&
            unread.threadId === thread.threadId
        )?.unreadCount
      }
      isExpanded={thread.isExpanded}
      onToggleExpanded={() => {
        if (thread.isExpanded) setExpanded(null)
        else expand(thread)
      }}
      onToggleFolded={() => {
        toggleFolded(thread)
      }}
      onLeaveExpanded={() => {
        setThreads(open =>
          open.map(other =>
            other === thread
              ? { ...other, isExpanded: false, isFolded: true, isAuto: false }
              : other
          )
        )
        void navigate(
          { pathname: location.pathname, search: location.search },
          { replace: true, state: { compose: true } }
        )
      }}
      onClose={() => {
        closeThread(thread)
      }}
      onOpenRoom={() => {
        goToMessage(thread.roomId, thread.threadId)
      }}
      onOpenQuote={messageId => {
        goToMessage(
          thread.roomId,
          messageId,
          messageId === thread.threadId ? undefined : thread.threadId
        )
      }}
      onOpenProfile={(userId, source) => {
        const isEveryone = userId === EVERYONE_MENTION.userId
        if (isEveryone) {
          app.tracking.trackUiAction({
            name: 'info_panel_toggled',
            roomId: thread.roomId,
            isOpen: true,
            input: 'pointer'
          })
        } else app.profile.trackProfileOpened(thread.roomId, source, 'pointer')
        const room = encodeURIComponent(
          isInEmbed ? frameRoomOf(lastEmbedPath.current) : thread.roomId
        )
        const query = new URLSearchParams(
          isEveryone ? { info: '1' } : { user: userId }
        ).toString()
        void navigate(`${isInEmbed ? '/embed' : ''}/rooms/${room}?${query}`)
      }}
    />
  )
  const expandedOne = threads.find(thread => thread.isExpanded)
  const isRoomRoute = /^(\/embed)?\/rooms\//.test(location.pathname)
  const collapseOutsideRooms = useEffectEvent(() => {
    if (expandedOne && !isRoomRoute) setExpanded(null)
  })
  useEffect(() => {
    collapseOutsideRooms()
  }, [isRoomRoute])
  const expandedThread: ExpandedThread | null = expandedOne
    ? {
        thread: expandedOne,
        view: renderThread(expandedOne),
        onCollapse: () => {
          setExpanded(null)
        }
      }
    : null
  useEffect(() => {
    void app.notifications.saveCallRingRule()
    void app.notifications.saveAssistantRequestRule()
  }, [app])
  return (
    <>
      <MailComposeHost />
      <CallFrameHost />
      <RoomNotices isInEmbed={isInEmbed} intentRoomId={intentRoomId} />
      <PageViews />
      <NewVersionDialog
        running={BUILD_ID}
        appName="Twake Chat"
        image={NEW_VERSION_IMAGE}
        imageBackground={NEW_VERSION_IMAGE_BACKGROUND}
        reload={releaseNotesReload(releaseNotesRoom, isInEmbed)}
      />
      <DeletedChatNotice />
      <AnalyticsConsentBar />
      <DeviceVerificationDialog />
      {intentRoom ? (
        <IntentRoomRoute
          isOutsideRoom={intentRoom.isOutsideRoom}
          intentActions={intentRoom.actions}
          onThread={openThread}
          expandedThread={expandedThread}
          onRoomShown={showRoom}
        />
      ) : embedEntry !== null && !isPathEmbedded ? (
        <StayInFrame back={lastEmbedPath.current} />
      ) : (
        <Routes>
          <Route
            path="/rooms/:roomId/*"
            element={
              <RoomScreen
                onThread={openThread}
                expandedThread={expandedThread}
                onRoomShown={showRoom}
              />
            }
          />
          <Route
            path="/embed/rooms/:roomId"
            element={
              <>
                <EmbedHistory />
                <EmbedBadges />
                <EmbedRoomRoute
                  onThread={openThread}
                  expandedThread={expandedThread}
                  onRoomShown={showRoom}
                />
              </>
            }
          />
          <Route path="/new" element={<CreateHubRoute />} />
          <Route path="/folders/new" element={<FolderRoute />} />
          <Route path="/folders/edit/:name" element={<FolderRoute />} />
          <Route path="/folders/builtin/:builtin" element={<FolderRoute />} />
          <Route path="/new/:kind" element={<CreateRoute />} />
          <Route
            path="/embed/new/:kind"
            element={
              <>
                <EmbedHistory />
                <CreateRoute />
              </>
            }
          />
          <Route path="/activity" element={<ActivityRoute />} />
          <Route path="/contacts" element={<ContactsScreen />} />
          <Route
            path="/settings"
            element={
              <Suspense>
                <SettingsScreen />
              </Suspense>
            }
          />
          <Route
            path="/settings/:section"
            element={
              <Suspense>
                <SettingsScreen />
              </Suspense>
            }
          />
          <Route
            path="*"
            element={
              <RoomScreen
                isHome
                onThread={openThread}
                expandedThread={expandedThread}
                onRoomShown={showRoom}
              />
            }
          />
        </Routes>
      )}
      <FloatingWindowStack>
        {threads
          .filter(
            thread => !thread.isExpanded && !isForumRoom(rooms, thread.roomId)
          )
          .map(renderThread)}
      </FloatingWindowStack>
    </>
  )
}
