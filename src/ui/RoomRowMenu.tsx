import { useEffect, useRef, useState, type ReactElement } from 'react'

import {
  Check,
  Dots,
  Eye,
  EyeClosed,
  Icon,
  Logout,
  Pin,
  Sound,
  Trash
} from '@linagora/twake-icons'
import { Alert, useTheme } from '@linagora/twake-mui'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { isUnread, type RoomTag } from '@/domain/readState'
import { type Result } from '@/domain/result'
import { IconAction } from '@/ds/IconAction/IconAction'
import { MessageToolbarMenu } from '@/ds/MessageToolbar/MessageToolbar'
import { PaneSnackbar } from '@/ds/PaneSnackbar/PaneSnackbar'
import { VolumeOff } from '@/ds/icons'

import { ConfirmDialog } from './ConfirmDialog'
import { announceDeletedChat } from './DeletedChatNotice'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { useI18n } from './useI18n'
import { watchLongPress } from './watchLongPress'

/**
 * Read or unread, mute, pin (a favourite), select, leave (delete for a direct
 * message, D225): from the room list.
 */
export function RoomRowMenu({
  entry,
  onSelect,
  onLeft
}: {
  entry: RoomListEntry
  /** Turns the selection mode of the list on, with this room ticked. */
  onSelect: () => void
  /** The room was left. */
  onLeft: () => void
}): ReactElement {
  const { t } = useI18n()
  const theme = useTheme()
  const { app } = useChatApp()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  // Right click on the row: the same menu, at the pointer (the button stays
  // the way in for the keyboard)
  const [point, setPoint] = useState<{ top: number; left: number } | null>(null)
  const marker = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const row = marker.current?.closest('li')
    if (!row) return
    const open = (event: MouseEvent): void => {
      event.preventDefault()
      setAnchor(null)
      setPoint({ top: event.clientY, left: event.clientX })
    }
    row.addEventListener('contextmenu', open)
    // A touch screen has no hover and no right click: a long press
    const stopWatching = watchLongPress(row, point => {
      setAnchor(null)
      setPoint(point)
    })
    return () => {
      row.removeEventListener('contextmenu', open)
      stopWatching()
    }
  }, [])
  const [failure, setFailure] = useState<string | null>(null)
  const [isLeaving, setIsLeaving] = useState(false)
  const unread = isUnread(entry.unread)
  // A direct message is deleted, never left: leaving is for groups (D225)
  const isDirect = entry.room.kind === 'direct'
  const label = t('rooms.options', { name: entry.room.name })
  const tag = entry.tag ?? null
  const isMuted = entry.notificationLevel === 'none'
  const run = (action: Promise<Result<string>>): void => {
    setAnchor(null)
    setPoint(null)
    void action.then(result => {
      if (!result.ok) setFailure(result.error)
      return result
    })
  }
  // The other place of the list, or back by kind when the room is there
  const toggleTag = (wanted: RoomTag): void => {
    run(
      app.rooms.setRoomTag(
        entry.room.id,
        tag === wanted ? null : wanted,
        'pointer'
      )
    )
  }

  return (
    <>
      <span ref={marker} hidden />
      <IconAction
        size="small"
        label={label}
        aria-haspopup="menu"
        aria-expanded={anchor !== null || point !== null}
        data-testid="room-row-menu"
        data-open={anchor !== null || point !== null}
        onClick={event => {
          setAnchor(event.currentTarget)
        }}
      >
        <Icon icon={Dots} size={14} />
      </IconAction>
      <MessageToolbarMenu
        anchor={anchor}
        point={point}
        placement="below"
        onClose={() => {
          setAnchor(null)
          setPoint(null)
        }}
        items={[
          {
            label: unread ? t('rooms.markRead') : t('rooms.markUnread'),
            icon: <Icon icon={unread ? Eye : EyeClosed} size={16} />,
            'data-testid': unread ? 'mark-read' : 'mark-unread',
            onClick: () => {
              run(
                unread
                  ? app.rooms.markRoomAsRead(entry.room.id, 'pointer')
                  : app.rooms.markRoomAsUnread(entry.room.id, 'pointer')
              )
            }
          },
          {
            label: isMuted ? t('rooms.unmute') : t('rooms.bulkMute'),
            icon: <Icon icon={isMuted ? Sound : VolumeOff} size={16} />,
            'data-testid': 'toggle-mute',
            onClick: () => {
              run(
                app.rooms.setNotificationLevel(
                  entry.room.id,
                  isMuted ? 'all' : 'none',
                  'pointer'
                )
              )
            }
          },
          {
            label: tag === 'favourite' ? t('rooms.unpin') : t('rooms.pin'),
            icon: <Icon icon={Pin} size={16} />,
            'data-testid': 'toggle-favourite',
            onClick: () => {
              toggleTag('favourite')
            }
          },
          {
            label: t('rooms.select'),
            icon: <Icon icon={Check} size={16} />,
            'data-testid': 'select-rooms',
            onClick: onSelect
          },
          {
            label: t(isDirect ? 'header.deleteChat' : 'settings.leave'),
            icon: (
              <Icon
                icon={isDirect ? Trash : Logout}
                size={16}
                color={theme.vars.palette.error.main}
              />
            ),
            'data-testid': isDirect ? 'row-delete-chat' : 'row-leave-room',
            isDestructive: true,
            onClick: () => {
              setIsLeaving(true)
            }
          }
        ]}
      />
      <ConfirmDialog
        open={isLeaving && isDirect}
        title={t('header.deleteTitle')}
        text={t('header.deleteText')}
        confirmLabel={t('header.deleteChat')}
        onClose={() => {
          setIsLeaving(false)
        }}
        onConfirm={() => {
          setIsLeaving(false)
          void app.rooms.deleteChat(entry.room.id, 'pointer').then(result => {
            if (result.ok) {
              announceDeletedChat(entry.room.id)
              onLeft()
            } else setFailure(result.error)
            return result
          })
        }}
      />
      <ConfirmDialog
        open={isLeaving && !isDirect}
        title={t('settings.leaveTitle', { name: entry.room.name })}
        text={t(
          entry.room.isOpenToAll
            ? entry.room.isAlone
              ? 'settings.leaveTextLast'
              : 'settings.leaveTextOpen'
            : 'settings.leaveText'
        )}
        confirmLabel={t('settings.leave')}
        onClose={() => {
          setIsLeaving(false)
        }}
        onConfirm={() => {
          setIsLeaving(false)
          void app.rooms.leaveRoom(entry.room.id, 'pointer').then(result => {
            if (result.ok) onLeft()
            else setFailure(result.error)
            return result
          })
        }}
      />
      <PaneSnackbar
        open={failure !== null}
        // An error stays until closed (WCAG 2.2.1)
        onClose={() => {
          setFailure(null)
        }}
      >
        <Alert
          severity="warning"
          onClose={() => {
            setFailure(null)
          }}
        >
          {t('chat.actionFailed', { reason: describeError(t, failure) })}
        </Alert>
      </PaneSnackbar>
    </>
  )
}
