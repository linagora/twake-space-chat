import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { useMatch, useNavigate } from 'react-router'

import { Icon } from '@linagora/twake-icons'
import { useMediaQuery, useTheme } from '@linagora/twake-mui'

import {
  defaultCallWindow,
  fitWindow,
  isCallFloating,
  moveWindow,
  parseCallWindow,
  placeCall,
  placeInCorner,
  resizeWindow,
  setWindowSize,
  type WindowCorner,
  type WindowRect,
  type WindowSize
} from '@/domain/callWindow'
import { roomIdOfRoute } from '@/domain/roomRoute'
import {
  CallBand,
  CallWindow,
  type CallWindowAction,
  type CallWindowMark
} from '@/ds/CallWindow/CallWindow'
import { Fullscreen, OpenInFull, Videocam } from '@/ds/icons'

import { useChatApp } from '../chatAppContext'
import { CallView } from '../lazyPanels'
import { roomListQuery } from '../queries'
import { useI18n, type Translate } from '../useI18n'
import { expandCall, notePlacement, useCallPlacement } from './callPlacement'
import { useCallRoomId } from './useCall'

const STORAGE_KEY = 'twake-chat:call-window'

const screenSize = (): { width: number; height: number } => ({
  width: window.innerWidth,
  height: window.innerHeight
})

function readWindow(): WindowRect {
  let stored: string | null = null
  try {
    stored = localStorage.getItem(STORAGE_KEY)
  } catch {
    // ponytail: no storage (a private window): the window starts in its place
  }
  const rect = parseCallWindow(stored)
  return rect ? fitWindow(rect, screenSize()) : defaultCallWindow(screenSize())
}

function keepWindow(rect: WindowRect): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rect))
  } catch {
    // ponytail: no storage: the place lasts as long as the page
  }
}

const CORNERS: { corner: WindowCorner; id: string; mark: CallWindowMark }[] = [
  {
    corner: 'top-left',
    id: 'top-left',
    mark: { x: 0, y: 0, width: 0.5, height: 0.5 }
  },
  {
    corner: 'top-right',
    id: 'top-right',
    mark: { x: 0.5, y: 0, width: 0.5, height: 0.5 }
  },
  {
    corner: 'bottom-left',
    id: 'bottom-left',
    mark: { x: 0, y: 0.5, width: 0.5, height: 0.5 }
  },
  {
    corner: 'bottom-right',
    id: 'bottom-right',
    mark: { x: 0.5, y: 0.5, width: 0.5, height: 0.5 }
  }
]

const SIZES: { size: WindowSize; share: number }[] = [
  { size: 'small', share: 0.35 },
  { size: 'medium', share: 0.6 },
  { size: 'large', share: 0.85 }
]

const cornerLabel = (corner: WindowCorner, t: Translate): string =>
  ({
    'top-left': t('call.windowTopLeft'),
    'top-right': t('call.windowTopRight'),
    'bottom-left': t('call.windowBottomLeft'),
    'bottom-right': t('call.windowBottomRight')
  })[corner]

const sizeLabel = (size: WindowSize, t: Translate): string =>
  ({
    small: t('call.windowSmall'),
    medium: t('call.windowMedium'),
    large: t('call.windowLarge')
  })[size]

/** The window of the call, on a large screen. */
function CallInWindow({
  roomId,
  title,
  onExpand
}: {
  roomId: string
  title: string
  onExpand: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [rect, setRect] = useState(readWindow)
  // What the pointer left: the last move may not be rendered yet
  const latest = useRef(rect)
  latest.current = rect
  // The same element while dragged: the call does not draw again at each pixel
  const call = useMemo(
    () => <CallView roomId={roomId} fills="always" />,
    [roomId]
  )
  useEffect(() => {
    const fit = (): void => {
      setRect(current => fitWindow(current, screenSize()))
    }
    window.addEventListener('resize', fit)
    return () => {
      window.removeEventListener('resize', fit)
    }
  }, [])
  const track = (change: 'moved' | 'resized'): void => {
    app.tracking.trackUiAction({
      name: 'call_window_changed',
      roomId,
      change,
      input: 'pointer'
    })
  }
  const choose = (next: WindowRect, change: 'moved' | 'resized'): void => {
    setRect(next)
    keepWindow(next)
    track(change)
  }
  const actions: CallWindowAction[] = [
    {
      id: 'expand',
      label: t('call.windowExpand'),
      icon: <Icon icon={Fullscreen} size={24} />,
      onClick: onExpand
    },
    ...CORNERS.map(({ corner, id, mark }, index): CallWindowAction => ({
      id,
      label: cornerLabel(corner, t),
      icon: mark,
      startsGroup: index === 0,
      onClick: () => {
        choose(placeInCorner(rect, corner, screenSize()), 'moved')
      }
    })),
    ...SIZES.map(({ size, share }, index): CallWindowAction => ({
      id: size,
      label: sizeLabel(size, t),
      icon: { x: 0, y: 1 - share, width: share, height: share },
      startsGroup: index === 0,
      onClick: () => {
        choose(setWindowSize(rect, size, screenSize()), 'resized')
      }
    }))
  ]
  return (
    <CallWindow
      data-testid="call-window"
      title={title}
      menuLabel={t('call.windowMenu')}
      menuIcon={<Icon icon={OpenInFull} size={18} />}
      actions={actions}
      rect={rect}
      onDrag={({ from, edge, dx, dy }) => {
        latest.current = edge
          ? resizeWindow(from, edge, dx, dy, screenSize())
          : moveWindow(from, dx, dy, screenSize())
        setRect(latest.current)
      }}
      onDone={kind => {
        keepWindow(latest.current)
        track(kind)
      }}
    >
      {call}
    </CallWindow>
  )
}

/**
 * The call the user left the room of, or detached, over every screen of the
 * frame (D571): a window on a large screen, a band on a phone. The media lives
 * in the adapter, so nothing of the call stops while it moves here. Never
 * inside Twake Space, whose call window already follows its tabs (ADR 012).
 */
export function FloatingCall(): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const navigate = useNavigate()
  const callRoomId = useCallRoomId()
  const route = useMatch('/rooms/:roomId/*')?.params.roomId
  const stored = useCallPlacement()
  const isNarrow = useMediaQuery(useTheme().breakpoints.down('md'))
  const { data: rooms } = useQuery({
    ...roomListQuery(app, accountKey),
    enabled: callRoomId !== null
  })
  const shownRoomId =
    route === undefined
      ? null
      : roomIdOfRoute(
          route,
          (rooms ?? []).map(({ room }) => room)
        )
  useEffect(() => {
    notePlacement({ shownRoomId, callRoomId })
  }, [shownRoomId, callRoomId])
  const placement = placeCall(stored, { shownRoomId, callRoomId })
  if (callRoomId === null || !isCallFloating(placement, callRoomId)) return null
  const title =
    rooms?.find(({ room }) => room.id === callRoomId)?.room.name ??
    t('call.title')
  const expand = (): void => {
    app.tracking.trackUiAction({
      name: 'call_window_changed',
      roomId: callRoomId,
      change: 'expanded',
      input: 'pointer'
    })
    expandCall()
    void navigate(`/rooms/${encodeURIComponent(callRoomId)}`)
  }
  return isNarrow ? (
    <CallBand
      label={title}
      actionLabel={t('call.bandExpand')}
      icon={<Icon icon={Videocam} />}
      onClick={expand}
    />
  ) : (
    <CallInWindow roomId={callRoomId} title={title} onExpand={expand} />
  )
}
