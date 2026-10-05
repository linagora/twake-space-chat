import { useState, type ReactElement } from 'react'
import { Route, Routes, useParams, useSearchParams } from 'react-router'

import { CenteredState } from '@/ds/CenteredState/CenteredState'
import { ChatShell } from '@/ds/ChatShell/ChatShell'
import { type ComposerSuggestion } from '@/ds/Composer/Composer'

import { ActivityScreen } from './ActivityScreen'
import { ChatPane } from './ChatPane'
import { DeviceVerificationDialog } from './DeviceVerificationDialog'
import { InfoPanel } from './InfoPanel'
import { NotificationsWatcher } from './NotificationsWatcher'
import { ProfilePanel } from './ProfilePanel'
import { RoomList } from './RoomList'
import { SecurityBanner } from './SecurityBanner'
import { ThreadPanel } from './ThreadPanel'
import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

function RoomScreen(): ReactElement {
  const { roomId = '' } = useParams()
  const id = decodeURIComponent(roomId)
  const [isInfoOpen, setIsInfoOpen] = useState(true)
  const [searchParams, setSearchParams] = useSearchParams()
  const threadId = searchParams.get('thread')
  const profileId = searchParams.get('user')
  const focusEventId = searchParams.get('event')
  const { app } = useChatApp()
  const [mention, setMention] = useState<{
    id: number
    suggestion: ComposerSuggestion
  } | null>(null)
  const openProfile = (
    userId: string,
    source: 'author' | 'mention' | 'warning'
  ): void => {
    app.trackProfileOpened(id, source, 'pointer')
    setSearchParams({ user: userId })
  }
  const closeThread = (): void => {
    setSearchParams({})
  }

  return (
    <ChatShell
      banner={
        <>
          <SecurityBanner />
          {/* Mounted even on a verified device: others may ask it to verify them */}
          <DeviceVerificationDialog />
        </>
      }
      start={<RoomList />}
      main={
        <ChatPane
          key={id}
          roomId={id}
          isInfoOpen={isInfoOpen}
          onToggleInfo={() => {
            setIsInfoOpen(open => !open)
          }}
          onOpenThread={nextThreadId => {
            app.trackThreadOpened(id, 'pointer')
            setSearchParams({ thread: nextThreadId })
          }}
          onOpenProfile={openProfile}
          mentionInsertion={mention}
          focusEventId={focusEventId}
        />
      }
      end={
        profileId ? (
          <ProfilePanel
            key={profileId}
            roomId={id}
            userId={profileId}
            onClose={closeThread}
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
        ) : threadId ? (
          <ThreadPanel
            key={threadId}
            roomId={id}
            threadId={threadId}
            onClose={closeThread}
            onOpenProfile={openProfile}
          />
        ) : isInfoOpen ? (
          <InfoPanel
            key={id}
            roomId={id}
            onClose={() => {
              setIsInfoOpen(false)
            }}
          />
        ) : undefined
      }
    />
  )
}

function ActivityRoute(): ReactElement {
  return (
    <ChatShell
      banner={<SecurityBanner />}
      start={<RoomList />}
      main={<ActivityScreen />}
    />
  )
}

function NoRoomScreen(): ReactElement {
  const { t } = useI18n()
  return (
    <ChatShell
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
  return (
    <>
      <NotificationsWatcher />
      <Routes>
        <Route path="/rooms/:roomId" element={<RoomScreen />} />
        <Route path="/activity" element={<ActivityRoute />} />
        <Route path="*" element={<NoRoomScreen />} />
      </Routes>
    </>
  )
}
