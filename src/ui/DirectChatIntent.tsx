import { skipToken, useQuery } from '@tanstack/react-query'
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement
} from 'react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router'

import { SplashLoader } from '@/ds/SplashLoader/SplashLoader'

import {
  IntentDock,
  IntentWindowActions,
  type IntentDockClient
} from './IntentDock'
import { IntentUnavailable } from './IntentUnavailable'
import { RoomsScreen } from './RoomsScreen'
import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'

const ROOM_SIZE = { width: 680, height: 740 }

interface DirectChatService extends IntentDockClient {
  notifyReadyToUse: () => void
  resizeClient: (dimensions: { width: number; height: number }) => void
  terminate: () => void
  cancel: () => void
}

/** Opens the usual room in the intent's iframe and keeps room navigation local. */
export function DirectChatIntent({
  userId,
  service,
  hasDock
}: {
  userId: string | null
  service: DirectChatService
  hasDock: boolean
}): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey, userId: ownUserId } = useChatApp()
  const target = userId === ownUserId ? null : userId
  const { data, status } = useQuery({
    queryKey: chatKeys.directChatIntent(accountKey, target),
    queryFn: target
      ? () => app.rooms.startDirectChat(target, 'auto')
      : skipToken,
    retry: false,
    staleTime: Infinity,
    gcTime: Infinity
  })
  const roomId = data?.ok ? data.roomId : null
  const ready = target === null || status !== 'pending'
  const notified = useRef(false)
  const [closed, setClosed] = useState(false)
  useEffect(() => {
    if (!ready || notified.current) return
    notified.current = true
    // The caller can cap these dimensions to the space available.
    if (roomId) service.resizeClient(ROOM_SIZE)
    service.notifyReadyToUse()
  }, [ready, roomId, service])

  const close = useCallback(() => {
    setClosed(true)
    if (roomId) service.terminate()
    else service.cancel()
  }, [roomId, service])

  if (closed) return null
  if (!ready) return <SplashLoader label={t('common.loading')} />
  if (!roomId) {
    return (
      <IntentUnavailable message={t('contacts.openFailed')} onClose={close} />
    )
  }
  return (
    <MemoryRouter initialEntries={[`/rooms/${encodeURIComponent(roomId)}`]}>
      <IntentDock
        roomId={roomId}
        fallbackName={target}
        client={hasDock ? service : null}
      >
        <IntentRoom roomId={roomId} onClose={close} />
      </IntentDock>
    </MemoryRouter>
  )
}

function IntentRoom({
  roomId,
  onClose
}: {
  roomId: string
  onClose: () => void
}): ReactElement {
  const isOutsideRoom = useIntentRoomRoute(roomId)
  return (
    <RoomsScreen
      intentRoom={{
        roomId,
        isOutsideRoom,
        actions: <IntentWindowActions onClose={onClose} />
      }}
    />
  )
}

/** Links outside the intent room open in regular Chat. */
function useIntentRoomRoute(roomId: string): boolean {
  const location = useLocation()
  const navigate = useNavigate()
  const intentPath = `/rooms/${encodeURIComponent(roomId)}`
  const isOutsideRoom = location.pathname !== intentPath
  useEffect(() => {
    if (!isOutsideRoom) return
    if (location.pathname !== '/') {
      window.open(
        window.location.origin +
          location.pathname +
          location.search +
          location.hash,
        '_blank',
        'noopener'
      )
    }
    void navigate(intentPath, { replace: true })
  }, [isOutsideRoom, intentPath, location, navigate])
  return isOutsideRoom
}
