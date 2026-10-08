import { useCallback, useEffect, useState, type ReactElement } from 'react'
import {
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams
} from 'react-router'

import { isEmbedded } from '@/app/embedSignIn'
import { CenteredState } from '@/ds/CenteredState/CenteredState'
import { ChatShell } from '@/ds/ChatShell/ChatShell'
import { type ComposerSuggestion } from '@/ds/Composer/Composer'
import { KeptPane } from '@/ds/DetailPage/DetailPage'

import { ActivityScreen } from './ActivityScreen'
import { AnalyticsConsentBar, PageViews } from './AnalyticsConsentBar'
import { FramedShell } from './AppFrame'
import { BroadcastList, useIsPage } from './BroadcastList'
import { ChatPane } from './ChatPane'
import { ContactsScreen } from './ContactsScreen'
import { CreateRoomScreen } from './CreateRoomScreen'
import { DeviceVerificationDialog } from './DeviceVerificationDialog'
import { EmbedBadges } from './EmbedBadges'
import { EmbedHistory } from './EmbedHistory'
import { InfoPanel } from './InfoPanel'
import { MailComposeHost } from './MailCompose'
import { NotificationsWatcher } from './NotificationsWatcher'
import { ProfilePanel } from './ProfilePanel'
import { RoomList } from './RoomList'
import { SecurityBanner } from './SecurityBanner'
import { SettingsScreen } from './SettingsScreen'
import { ThreadPanel } from './ThreadPanel'
import { IncomingCallBanner } from './calls/IncomingCallBanner'
import { useIsInCall } from './calls/useCall'
import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/** The names of the three regions, for screen readers and F6. */
function useShellLabels(): { start: string; main: string; end: string } {
  const { t } = useI18n()
  return {
    start: t('regions.conversations'),
    main: t('regions.main'),
    end: t('regions.details')
  }
}

/** The thread shown in its window, whatever room is on screen. */
interface OpenThread {
  roomId: string
  threadId: string
}

/**
 * One room. Inside Twake Space (D39, `/embed/rooms/:roomId`): the room alone,
 * with its side pane, without the frame and the room list of Chat.
 */
function RoomScreen({
  isEmbedded = false,
  onThread
}: {
  isEmbedded?: boolean
  onThread: (thread: OpenThread) => void
}): ReactElement {
  const { roomId = '' } = useParams()
  const id = decodeURIComponent(roomId)
  // A room opens on its conversation: the info panel waits for its button
  // or for the search of the header, which opens it on its search
  const [infoPanel, setInfoPanel] = useState<'closed' | 'info' | 'search'>(
    'closed'
  )
  const isInfoOpen = infoPanel !== 'closed'
  // Another room opens on its conversation
  useEffect(() => {
    setInfoPanel('closed')
  }, [id])
  const labels = useShellLabels()
  // The room list folds by itself during a call, and comes back after it;
  // what the user chose holds until the call starts or ends
  const isInCall = useIsInCall(id)
  const [foldChoice, setFoldChoice] = useState<{
    isInCall: boolean
    isFolded: boolean
  } | null>(null)
  const isListFolded =
    foldChoice?.isInCall === isInCall ? foldChoice.isFolded : isInCall
  const [searchParams, setSearchParams] = useSearchParams()
  const threadId = searchParams.get('thread')
  const profileId = searchParams.get('user')
  const focusEventId = searchParams.get('event')
  const { app } = useChatApp()
  const [mention, setMention] = useState<{
    id: number
    suggestion: ComposerSuggestion
  } | null>(null)
  // Stable: a new function would render every message again
  const openProfile = useCallback(
    (userId: string, source: 'author' | 'mention' | 'warning'): void => {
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
      return params
    })
  }
  // `?thread=` only opens the window: it stays open when the user moves to
  // another room (D3)
  useEffect(() => {
    if (threadId) onThread({ roomId: id, threadId })
  }, [id, threadId, onThread])

  const Shell = isEmbedded ? ChatShell : FramedShell
  // Inside Twake Space the info opens beside the conversation (D103), in
  // Chat in its place (D75)
  const infoView = (
    <InfoPanel
      key={`${id}:${infoPanel}`}
      roomId={id}
      isSide={isEmbedded}
      startsSearching={infoPanel === 'search'}
      onClose={() => {
        setInfoPanel('closed')
      }}
    />
  )
  // A Broadcast opens beside the other Broadcasts (D90)
  const isPage = useIsPage(id)

  return (
    <Shell
      labels={labels}
      narrowPane={profileId || (isEmbedded && isInfoOpen) ? 'end' : 'main'}
      isStartFolded={isListFolded}
      banner={
        <>
          <SecurityBanner />
          {/* Mounted even on a verified device: others may ask it to verify them */}
          <DeviceVerificationDialog />
        </>
      }
      start={isEmbedded ? undefined : isPage ? <BroadcastList /> : <RoomList />}
      main={
        <>
          {/* The info takes the place of the conversation (as the Flutter
              Twake Chat); the conversation stays mounted under it: its call,
              its scroll and its draft wait for the way back */}
          <KeptPane isHidden={isInfoOpen && !isEmbedded}>
            <ChatPane
              key={id}
              roomId={id}
              isEmbedded={isEmbedded}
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
          </KeptPane>
          {isInfoOpen && !isEmbedded ? infoView : null}
        </>
      }
      end={
        profileId ? (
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
        ) : isInfoOpen && isEmbedded ? (
          infoView
        ) : undefined
      }
    />
  )
}

function ActivityRoute(): ReactElement {
  const labels = useShellLabels()
  return (
    <FramedShell
      labels={labels}
      narrowPane="main"
      banner={<SecurityBanner />}
      start={<RoomList />}
      main={<ActivityScreen />}
    />
  )
}

function BroadcastsRoute(): ReactElement {
  const { t } = useI18n()
  const labels = useShellLabels()
  return (
    <FramedShell
      labels={labels}
      narrowPane="start"
      banner={<SecurityBanner />}
      start={<BroadcastList />}
      main={<CenteredState text={t('broadcasts.none')} />}
    />
  )
}

function CreateRoute(): ReactElement {
  return <CreateRoomScreen labels={useShellLabels()} />
}

function NoRoomScreen(): ReactElement {
  const { t } = useI18n()
  const labels = useShellLabels()
  return (
    <FramedShell
      labels={labels}
      narrowPane="start"
      banner={
        <>
          <SecurityBanner />
          {/* Mounted even on a verified device: others may ask it to verify them */}
          <DeviceVerificationDialog />
        </>
      }
      start={<RoomList />}
      main={<CenteredState text={t('rooms.none')} />}
    />
  )
}

export function RoomsScreen(): ReactElement {
  // Inside Twake Space, the room alone: its own call shows in its banner,
  // the rings of the other rooms stay with Chat on its own; a frame of
  // another origin may not ask for notifications
  const isInEmbed = isEmbedded(useLocation().pathname)
  const { app } = useChatApp()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  // Above the routes: the window stays open while the user moves around the
  // app, to answer in the thread (D3). One window: another thread replaces it.
  const [thread, setThread] = useState<OpenThread | null>(null)
  // An account rule: written from the frame of Twake Space too, so that the
  // phone of whoever uses Chat only there rings (D105)
  useEffect(() => {
    void app.notifications.saveCallRingRule()
  }, [app])
  return (
    <>
      {isInEmbed ? null : (
        <>
          <NotificationsWatcher />
          <IncomingCallBanner />
          <MailComposeHost />
        </>
      )}
      <PageViews />
      <AnalyticsConsentBar />
      <Routes>
        <Route
          path="/rooms/:roomId"
          element={<RoomScreen onThread={setThread} />}
        />
        <Route
          path="/embed/rooms/:roomId"
          element={
            <>
              <EmbedHistory />
              <EmbedBadges />
              <RoomScreen isEmbedded onThread={setThread} />
            </>
          }
        />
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
        <Route path="/broadcasts" element={<BroadcastsRoute />} />
        <Route path="/contacts" element={<ContactsScreen />} />
        <Route path="/settings" element={<SettingsScreen />} />
        <Route path="/settings/:section" element={<SettingsScreen />} />
        <Route path="*" element={<NoRoomScreen />} />
      </Routes>
      {thread ? (
        <ThreadPanel
          key={`${thread.roomId}:${thread.threadId}`}
          roomId={thread.roomId}
          threadId={thread.threadId}
          onClose={() => {
            setThread(null)
            if (searchParams.has('thread')) {
              setSearchParams(params => {
                params.delete('thread')
                params.delete('event')
                return params
              })
            }
          }}
          onOpenProfile={(userId, source) => {
            app.profile.trackProfileOpened(thread.roomId, source, 'pointer')
            // The profile shows beside the room of the thread
            const room = encodeURIComponent(thread.roomId)
            const query = new URLSearchParams({ user: userId }).toString()
            void navigate(`${isInEmbed ? '/embed' : ''}/rooms/${room}?${query}`)
          }}
        />
      ) : null}
    </>
  )
}
