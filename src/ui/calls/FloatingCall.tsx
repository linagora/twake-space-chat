import { useEffect, useMemo, useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Icon } from '@linagora/twake-icons'
import { useMediaQuery, useTheme } from '@linagora/twake-mui'

import {
  fitWindow,
  isCallFloating,
  moveWindow,
  placeCall,
  placeInCorner,
  resizeWindow,
  type WindowCorner,
  type WindowRect
} from '@/domain/callWindow'
import { CallBand } from '@/ds/CallWindow/CallBand'
import {
  CallWindow,
  type CallWindowAction,
  type CallWindowMark
} from '@/ds/CallWindow/CallWindow'
import { Fullscreen, OpenInFull, PictureInPicture, Videocam } from '@/ds/icons'

import { useChatApp } from '../chatAppContext'
import { useI18n, type Translate } from '../useI18n'
import { CallSurface } from './CallSurface'
import { expandCall, useCallPlacement } from './callPlacement'
import { keepWindow, readWindow, screenSize } from './callWindowStorage'
import { canPopOutCall, popOutCall } from './popOut'
import { useFrameState } from './useCall'
import { useNotePlacement } from './useNotePlacement'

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

const cornerLabel = (corner: WindowCorner, t: Translate): string =>
  ({
    'top-left': t('call.windowTopLeft'),
    'top-right': t('call.windowTopRight'),
    'bottom-left': t('call.windowBottomLeft'),
    'bottom-right': t('call.windowBottomRight')
  })[corner]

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
  const isFramed = useFrameState() !== 'none'
  const [rect, setRect] = useState(readWindow)
  const call = useMemo(
    () => <CallSurface roomId={roomId} fills="always" layer="window" />,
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
    ...(canPopOutCall() && !isFramed
      ? [
          {
            id: 'pop-out',
            label: t('call.windowPopOut'),
            icon: <Icon icon={PictureInPicture} size={24} />,
            onClick: () => {
              popOutCall('pointer')
            }
          }
        ]
      : []),
    ...CORNERS.map(({ corner, id, mark }, index): CallWindowAction => ({
      id,
      label: cornerLabel(corner, t),
      icon: mark,
      startsGroup: index === 0,
      onClick: () => {
        choose(placeInCorner(rect, corner, screenSize()), 'moved')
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
      clearBody={isFramed}
      onDrag={({ from, edge, dx, dy }) =>
        edge
          ? resizeWindow(from, edge, dx, dy, screenSize())
          : moveWindow(from, dx, dy, screenSize())
      }
      onDone={(kind, next) => {
        choose(next, kind)
      }}
    >
      {call}
    </CallWindow>
  )
}

function floatingRoomId(
  stored: ReturnType<typeof useCallPlacement>,
  now: { shownRoomId: string | null; callRoomId: string | null }
): string | null {
  const { callRoomId } = now
  if (callRoomId === null || stored.poppedOutRoomId === callRoomId) return null
  return isCallFloating(placeCall(stored, now), callRoomId) ? callRoomId : null
}

export function FloatingCall(): ReactElement | null {
  const { shownRoomId, callRoomId, rooms } = useNotePlacement()
  const { t } = useI18n()
  const { app } = useChatApp()
  const navigate = useNavigate()
  const stored = useCallPlacement()
  const isNarrow = useMediaQuery(useTheme().breakpoints.down('md'))
  const isFramed = useFrameState() !== 'none'
  const roomId = floatingRoomId(stored, { shownRoomId, callRoomId })
  if (roomId === null) return null
  const title =
    rooms?.find(({ room }) => room.id === roomId)?.room.name ?? t('call.title')
  const expand = (): void => {
    app.tracking.trackUiAction({
      name: 'call_window_changed',
      roomId: roomId,
      change: 'expanded',
      input: 'pointer'
    })
    expandCall()
    void navigate(`/rooms/${encodeURIComponent(roomId)}`)
  }
  return isNarrow ? (
    <CallBand
      label={title}
      actionLabel={t('call.bandExpand')}
      icon={<Icon icon={Videocam} />}
      onClick={expand}
      {...(isFramed
        ? {
            leaveLabel: t('call.leave'),
            onLeave: () => {
              void app.calls.callControls?.leave('pointer')
            }
          }
        : {})}
    />
  ) : (
    <CallInWindow roomId={roomId} title={title} onExpand={expand} />
  )
}
