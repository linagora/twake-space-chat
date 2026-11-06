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
  useSearchParams
} from 'react-router'

import { isEmbedded } from '@/app/embedSignIn'
import { findSpaceGeneral } from '@/domain/room'
import { roomIdOfRoute } from '@/domain/roomRoute'
import { CenteredState } from '@/ds/CenteredState/CenteredState'
import { ChatShell } from '@/ds/ChatShell/ChatShell'
import { type ComposerSuggestion } from '@/ds/Composer/Composer'
import { KeptPage } from '@/ds/DetailPage/DetailPage'
import { FloatingWindowStack } from '@/ds/FloatingWindow/FloatingWindow'
import { MainColumn } from '@/ds/MainColumn/MainColumn'

import { ActivityScreen } from './ActivityScreen'
import { AnalyticsConsentBar, PageViews } from './AnalyticsConsentBar'
import { FramedShell } from './AppFrame'
import { AssistantQuestionHost } from './AssistantQuestionHost'
import { ChatPane } from './ChatPane'
import { ContactsList, ContactsScreen } from './ContactsScreen'
import { DeletedChatNotice } from './DeletedChatNotice'
import { DeviceVerificationDialog } from './DeviceVerificationDialog'
import { EmbedBadges } from './EmbedBadges'
import { EmbedHistory } from './EmbedHistory'
import { EmbedNotifications } from './EmbedNotifications'
import { FolderPage } from './FolderPage'
import { InfoPanel } from './InfoPanel'
import { MailComposeHost } from './MailCompose'
import { NotificationsWatcher } from './NotificationsWatcher'
import { ProfilePanel } from './ProfilePanel'
import { RoomList } from './RoomList'
import { SecurityBanner } from './SecurityBanner'
import { ThreadPanel } from './ThreadPanel'
import { EmbedCall } from './calls/EmbedCall'
import { CallDeclinedNotice } from './calls/CallDeclinedNotice'
import { IncomingCallBanner } from './calls/IncomingCallBanner'
import { useIsCallInRoom } from './calls/callPlacement'
import { useCallRoomId } from './calls/useCall'
import { useChatApp } from './chatAppContext'
import { asCreateKind } from './createPath'
import {
  CreatePage,
  CreateRoomScreen,
  CreateRoomView,
  orLoadFailed,
  prefetchPanels
} from './lazyPanels'
import { roomListQuery } from './queries'
import { markRoomOpenStart } from './roomOpenTiming'
import { useFolders } from './useFolders'
import { useI18n } from './useI18n'
import { useMyAssistantRoomId } from './useMyBot'

// The settings stay out of the first page: their own chunk, once opened
const SettingsScreen = lazy(
  orLoadFailed<object>(() =>
    import('./SettingsScreen').then(module => ({
      default: module.SettingsScreen
    }))
  )
)
// Loaded under /embed/, this document is the frame of Twake Space: it shows
// the room alone and never the frame of Chat, whatever a link asks (D39)
const embedEntry = isEmbedded()
  ? window.location.pathname + window.location.search
  : null

/** The names of the three regions, for screen readers and F6. */
function useShellLabels(): { start: string; main: string; end: string } {
  const { t } = useI18n()
  return {
    start: t('regions.conversations'),
    main: t('regions.main'),
    end: t('regions.details')
  }
}

/** The thread windows open at once. */
const MAX_THREAD_WINDOWS = 3

/** A thread shown in its window, whatever room is on screen. */
interface OpenThread {
  roomId: string
  threadId: string
  /** In the middle column, in place of the conversation of its room. */
  isExpanded?: boolean
}

/** The thread in the middle column, drawn by the screen that keeps it. */
interface ExpandedThread {
  thread: OpenThread
  view: ReactElement
  onCollapse: () => void
}

/**
 * The room a route shows. Twake Space frames its spaces by the id of their
 * Matrix space; their Chat tab is their General room (D132), the space
 * itself while the bridge has not made one.
 */
function useShownRoomId(routeId: string, isEmbedded: boolean): string {
  const { app, accountKey } = useChatApp()
  const isAlias = routeId.startsWith('#')
  // ponytail: the space shows until the list answers, read from the device
  const { data: rooms } = useQuery({
    ...roomListQuery(app, accountKey),
    enabled: isEmbedded || isAlias
  })
  const listed = (rooms ?? []).map(({ room }) => room)
  // A link by address (#general:server) shows the room of the list it names;
  // one the user is not in shows its preview and offers to join it
  const shownId = roomIdOfRoute(routeId, listed)
  if (!isEmbedded) return shownId
  return findSpaceGeneral(listed, shownId)?.id ?? shownId
}

/**
 * One room. Inside Twake Space (D39, `/embed/rooms/:roomId`): the room alone,
 * with its side pane, without the frame and the room list of Chat.
 */
function RoomScreen({
  isEmbedded = false,
  onThread,
  expandedThread
}: {
  isEmbedded?: boolean
  onThread: (thread: OpenThread) => void
  expandedThread: ExpandedThread | null
}): ReactElement {
  const { roomId = '' } = useParams()
  const frameId = useShownRoomId(decodeURIComponent(roomId), isEmbedded)
  // Inside Twake Space, while a call lasts, the room of the call, its
  // conversation beside it, whichever room it is (D195)
  const callRoomId = useCallRoomId()
  const id = isEmbedded && callRoomId !== null ? callRoomId : frameId
  // Idempotent: the render of a transition may run more than once
  markRoomOpenStart(id)
  const isAwayFromFrame = id !== frameId
  // A room opens on its conversation: the info panel waits for its button
  // or for the search of the header, which opens it on its search,
  // or for « Medias » of the header menu, on its Media tab (D188).
  // The choice is kept with its room: another room opens on its
  // conversation from its first render, so its info never mounts on the way.
  // Leaving the room forgets it, so a room comes back on its conversation
  // too: state adjusted during render, React renders again before it
  // commits (react.dev, « Adjusting some state when a prop changes »)
  const [infoChoice, setInfoChoice] = useState<{
    roomId: string
    panel: 'closed' | 'info' | 'search' | 'media' | 'pins'
  } | null>(null)
  if (infoChoice !== null && infoChoice.roomId !== id) setInfoChoice(null)
  const infoPanel = infoChoice?.roomId === id ? infoChoice.panel : 'closed'
  const setInfoPanel = (panel: typeof infoPanel): void => {
    setInfoChoice({ roomId: id, panel })
  }
  const isInfoOpen = infoPanel !== 'closed'
  // `?search=1` (the Search tile of a person) opens the info of the room on
  // its search, in place of the profile
  const [searchParams, setSearchParams] = useSearchParams()
  const isSearchAsked = searchParams.get('search') !== null
  useEffect(() => {
    if (!isSearchAsked) return
    setInfoChoice({ roomId: id, panel: 'search' })
    setSearchParams(
      params => {
        params.delete('search')
        params.delete('user')
        return params
      },
      { replace: true }
    )
  }, [id, isSearchAsked, setSearchParams])
  const labels = useShellLabels()
  // `/rooms/:id/new/...`: Create takes the main view, the room list beside
  // it; back returns to the room (D326)
  const createMatch = useMatch('/rooms/:roomId/new/*')
  const createKind = createMatch?.params['*']?.split('/')[0]
  // The Contacts and Activity tabs take the place of the room list
  const isContactsTab = useMatch('/rooms/:roomId/contacts') !== null
  const isActivityTab = useMatch('/rooms/:roomId/activity') !== null
  const tab = isContactsTab ? 'contacts' : isActivityTab ? 'activity' : null
  // The room list folds by itself during a call, and comes back after it;
  // what the user chose holds until the call starts or ends
  const isInCall = useIsCallInRoom(id)
  const [foldChoice, setFoldChoice] = useState<{
    isInCall: boolean
    isFolded: boolean
  } | null>(null)
  const isListFolded =
    foldChoice?.isInCall === isInCall ? foldChoice.isFolded : isInCall
  const threadId = searchParams.get('thread')
  const profileId = searchParams.get('user')
  // With `?thread=`, the message is in the window of the thread, not here
  const focusEventId = threadId ? null : searchParams.get('event')
  const { app } = useChatApp()
  const [mention, setMention] = useState<{
    id: number
    suggestion: ComposerSuggestion
  } | null>(null)
  // Stable: a new function would render every message again
  const openProfile = useCallback(
    (
      userId: string,
      source: 'author' | 'mention' | 'warning' | 'header_menu'
    ): void => {
      app.profile.trackProfileOpened(id, source, 'pointer')
      setSearchParams({ user: userId })
    },
    [app, id, setSearchParams]
  )
  const openThread = useCallback(
    (nextThreadId: string): void => {
      app.threads.trackThreadOpened(id, 'pointer')
      setSearchParams({ thread: nextThreadId })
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
  // `?thread=` only opens the window: it stays open when the user moves to
  // another room (D3), and never opens again for the room shown next
  const openThreadWindow = useEffectEvent((nextThreadId: string) => {
    onThread({ roomId: id, threadId: nextThreadId })
  })
  useEffect(() => {
    if (threadId) openThreadWindow(threadId)
  }, [threadId])
  // An expanded thread takes the place of the conversation of its room only:
  // in another room, or on Create, it goes back to its window
  const isThreadShown =
    expandedThread?.thread.roomId === id && createMatch === null
  const collapseThread = useEffectEvent(() => {
    expandedThread?.onCollapse()
  })
  useEffect(() => {
    if (expandedThread && !isThreadShown) collapseThread()
  }, [expandedThread, isThreadShown])
  // The room of a call comes and goes under the same address: what the
  // address points to in the room left (a profile, a message) goes (D195)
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

  const Shell = isEmbedded ? ChatShell : FramedShell
  // The info opens beside the conversation, in Chat as inside Twake Space
  // (D103, D192)
  const infoView = (
    <InfoPanel
      key={`${id}:${infoPanel}`}
      roomId={id}
      isSide={isEmbedded}
      startsSearching={infoPanel === 'search'}
      startsWithPins={infoPanel === 'pins'}
      initialTab={infoPanel === 'media' ? 'media' : undefined}
      onClose={() => {
        setInfoPanel('closed')
      }}
    />
  )
  return (
    <Shell
      labels={labels}
      narrowPane={
        tab
          ? 'start'
          : createMatch
            ? 'main'
            : profileId || isInfoOpen
              ? 'end'
              : 'main'
      }
      isStartFolded={isListFolded}
      onEndClose={
        profileId
          ? closeProfile
          : () => {
              setInfoPanel('closed')
            }
      }
      banner={<SecurityBanner />}
      start={
        isEmbedded ? undefined : tab === 'contacts' ? (
          <ContactsList />
        ) : tab === 'activity' ? (
          <ActivityScreen />
        ) : (
          <RoomList />
        )
      }
      main={
        createMatch ? (
          <MainColumn>
            {createKind ? (
              <CreateRoomView
                key={createKind}
                kind={asCreateKind(createKind)}
              />
            ) : (
              <CreatePage />
            )}
          </MainColumn>
        ) : isThreadShown ? (
          <MainColumn>{expandedThread.view}</MainColumn>
        ) : (
          <ChatPane
            key={id}
            roomId={id}
            isEmbedded={isEmbedded}
            isAwayFromFrame={isAwayFromFrame}
            isInfoOpen={isInfoOpen}
            onToggleInfo={() => {
              app.tracking.trackUiAction({
                name: 'info_panel_toggled',
                roomId: id,
                isOpen: !isInfoOpen,
                input: 'pointer'
              })
              setInfoPanel(isInfoOpen ? 'closed' : 'info')
            }}
            onSearch={() => {
              setInfoPanel('search')
            }}
            onShowPins={() => {
              setInfoPanel('pins')
            }}
            onOpenThread={openThread}
            onOpenProfile={openProfile}
            mentionInsertion={mention}
            focusEventId={focusEventId}
            isListFolded={isListFolded}
            onToggleList={() => {
              app.tracking.trackUiAction({
                name: 'room_list_folded',
                roomId: id,
                isFolded: !isListFolded,
                input: 'pointer'
              })
              setFoldChoice({ isInCall, isFolded: !isListFolded })
            }}
          />
        )
      }
      end={
        createMatch || (!profileId && !isInfoOpen) ? undefined : (
          <>
            {/* The info waits under a profile opened from it: same tab, same
                place in the scroll when the profile closes */}
            {isInfoOpen ? (
              <KeptPage isHidden={profileId !== null}>{infoView}</KeptPage>
            ) : null}
            {profileId ? (
              <ProfilePanel
                key={profileId}
                roomId={id}
                userId={profileId}
                onClose={closeProfile}
                onMention={person => {
                  setMention({
                    id: Date.now(),
                    suggestion: {
                      id: person.userId,
                      label: person.name,
                      detail: person.userId
                    }
                  })
                }}
              />
            ) : null}
          </>
        )
      }
    />
  )
}

/** The id of the room Space framed, in an embed path with its query. */
function frameRoomOf(path: string): string {
  const id = /^\/embed\/rooms\/([^/?#]+)/.exec(path)?.[1] ?? ''
  try {
    return decodeURIComponent(id)
  } catch {
    return id
  }
}

/**
 * A path of Chat inside the frame of Twake Space: the frame keeps its one
 * room (D39). Another room opens in a tab of Chat, as Space cannot be asked
 * to show it; any other path goes back to the room (D144). Renders nothing.
 */
function StayInFrame({ back }: { back: string }): null {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const frameRoom = frameRoomOf(back)
  const shownRoom = useShownRoomId(frameRoom, true)
  useEffect(() => {
    const target = /^\/rooms\/([^/]+)/.exec(pathname)?.[1]
    const targetId = target === undefined ? null : decodeURIComponent(target)
    if (targetId !== null && targetId !== frameRoom && targetId !== shownRoom) {
      window.open(pathname + search, '_blank', 'noopener')
      void navigate(back, { replace: true })
      return
    }
    // The room of the frame keeps the id Space framed, never that of its
    // General: Space would read another resource and load the frame again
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

function ActivityRoute(): ReactElement {
  const { t } = useI18n()
  const labels = useShellLabels()
  return (
    <FramedShell
      labels={labels}
      narrowPane="start"
      banner={<SecurityBanner />}
      start={<ActivityScreen />}
      main={
        <CenteredState
          image="/images/no-chat-selected.svg"
          text={t('rooms.none')}
        />
      }
    />
  )
}

/**
 * The room Twake Space frames. `?create=<kind>` makes a conversation in that
 * space instead, the way `?call=start` starts a call: Twake Space only
 * reaches paths under the room route (D39).
 */
function EmbedRoomRoute({
  onThread,
  expandedThread
}: {
  onThread: (thread: OpenThread) => void
  expandedThread: ExpandedThread | null
}): ReactElement {
  const { roomId } = useParams()
  const [searchParams] = useSearchParams()
  const kind = searchParams.get('create')
  const labels = useShellLabels()
  if (kind !== null && roomId !== undefined)
    return <CreateRoomScreen labels={labels} kind={kind} parentId={roomId} />
  return (
    <RoomScreen
      isEmbedded
      onThread={onThread}
      expandedThread={expandedThread}
    />
  )
}

function CreateRoute(): ReactElement {
  return <CreateRoomScreen labels={useShellLabels()} />
}

/** The Create page in the main view, the room list beside it (D326). */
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

/**
 * « Create folder » and « Edit folder » in the main view, the room list
 * beside it (D326; D308 put them in its place). Back where the user was.
 */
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
  // A built-in by its kind (D354); one hidden or unknown is no page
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
          {/* The chats already in the folder are ticked once both are read */}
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
                // Back where the list was; a new folder comes back chosen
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

function NoRoomScreen(): ReactElement {
  const { t } = useI18n()
  const labels = useShellLabels()
  return (
    <FramedShell
      labels={labels}
      narrowPane="start"
      banner={<SecurityBanner />}
      start={<RoomList />}
      main={
        <CenteredState
          image="/images/no-chat-selected.svg"
          text={t('rooms.none')}
        />
      }
    />
  )
}

export function RoomsScreen(): ReactElement {
  // Inside Twake Space, the room alone, and the calls of every room (D110);
  // a frame of another origin may not ask for notifications
  const location = useLocation()
  const isPathEmbedded = isEmbedded(location.pathname)
  const isInEmbed = embedEntry !== null || isPathEmbedded
  const lastEmbedPath = useRef(embedEntry ?? '/')
  useEffect(() => {
    if (isPathEmbedded) {
      lastEmbedPath.current = location.pathname + location.search
    }
  }, [isPathEmbedded, location.pathname, location.search])
  const { app } = useChatApp()
  // The panels a room opens later: fetched while the browser is idle
  useEffect(prefetchPanels, [])
  const navigate = useNavigate()
  const [, setSearchParams] = useSearchParams()
  // Above the routes: the window stays open while the user moves around the
  // app, to answer in the thread (D3). One window per thread, the newest on
  // the right, folded or not (D309)
  const [threads, setThreads] = useState<OpenThread[]>([])
  const openThread = useCallback((thread: OpenThread): void => {
    setThreads(open =>
      open.some(
        other =>
          other.roomId === thread.roomId && other.threadId === thread.threadId
      )
        ? open
        : // ponytail: three at most, the oldest goes; as many as fit the
          // width if users ask for more
          [thread, ...open].slice(0, MAX_THREAD_WINDOWS)
    )
  }, [])
  const setExpanded = useCallback((thread: OpenThread | null): void => {
    setThreads(open =>
      open.map(other => ({ ...other, isExpanded: other === thread }))
    )
  }, [])
  const renderThread = (thread: OpenThread): ReactElement => (
    <ThreadPanel
      key={`${thread.roomId}:${thread.threadId}`}
      roomId={thread.roomId}
      threadId={thread.threadId}
      isExpanded={thread.isExpanded}
      onToggleExpanded={() => {
        setExpanded(thread.isExpanded ? null : thread)
      }}
      onClose={() => {
        setThreads(open => open.filter(other => other !== thread))
        // Read from the address as it is now: a value of an earlier render
        // would leave `?thread=`, and the same thread could not open again
        // from it
        setSearchParams(params => {
          if (params.get('thread') === thread.threadId) {
            params.delete('thread')
            params.delete('event')
          }
          return params
        })
      }}
      onOpenProfile={(userId, source) => {
        app.profile.trackProfileOpened(thread.roomId, source, 'pointer')
        // The profile shows beside the room of the thread; in the frame,
        // under the id Space framed, never that of its General (D144)
        const room = encodeURIComponent(
          isInEmbed ? frameRoomOf(lastEmbedPath.current) : thread.roomId
        )
        const query = new URLSearchParams({ user: userId }).toString()
        void navigate(`${isInEmbed ? '/embed' : ''}/rooms/${room}?${query}`)
      }}
    />
  )
  const expandedOne = threads.find(thread => thread.isExpanded)
  // Away from the rooms, nothing shows it: back to its window
  const isRoomRoute = /^(\/embed)?\/rooms\//.test(location.pathname)
  useEffect(() => {
    if (expandedOne && !isRoomRoute) setExpanded(null)
  }, [expandedOne, isRoomRoute, setExpanded])
  const expandedThread: ExpandedThread | null = expandedOne
    ? {
        thread: expandedOne,
        view: renderThread(expandedOne),
        onCollapse: () => {
          setExpanded(null)
        }
      }
    : null
  // An account rule: written from the frame of Twake Space too, so that the
  // phone of whoever uses Chat only there rings (D106)
  useEffect(() => {
    void app.notifications.saveCallRingRule()
    void app.notifications.saveAssistantRequestRule()
  }, [app])
  return (
    <>
      {isInEmbed ? (
        <>
          <EmbedCall />
          <EmbedNotifications />
          <AssistantQuestionHost isEmbedded />
        </>
      ) : (
        <>
          <NotificationsWatcher />
          <AssistantQuestionHost />
          <IncomingCallBanner />
          <CallDeclinedNotice />
          <MailComposeHost />
        </>
      )}
      <PageViews />
      <DeletedChatNotice />
      <AnalyticsConsentBar />
      {/* On every page, even on a verified device: others may ask it to
          verify them, and the banner of any page may start one */}
      <DeviceVerificationDialog />
      {embedEntry !== null && !isPathEmbedded ? (
        <StayInFrame back={lastEmbedPath.current} />
      ) : (
        <Routes>
          <Route
            path="/rooms/:roomId/*"
            element={
              <RoomScreen
                onThread={openThread}
                expandedThread={expandedThread}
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
          <Route path="*" element={<NoRoomScreen />} />
        </Routes>
      )}
      <FloatingWindowStack>
        {threads.filter(thread => !thread.isExpanded).map(renderThread)}
      </FloatingWindowStack>
    </>
  )
}
