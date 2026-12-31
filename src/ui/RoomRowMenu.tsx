import { useEffect, useRef, useState, type ReactElement } from 'react'

import {
  Check,
  Dots,
  Eye,
  EyeClosed,
  Icon,
  Link,
  Logout,
  Pin,
  Plus,
  Sound,
  Trash
} from '@linagora/twake-icons'
import { useTheme } from '@linagora/twake-mui'

import { type ChatApp } from '@/app/createChatApp'
import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { isRoomUnread, type RoomTag } from '@/domain/readState'
import { type Result } from '@/domain/result'
import { IconAction } from '@/ds/IconAction/IconAction'
import { MessageToolbarMenu } from '@/ds/MessageToolbar/MessageToolbar'
import { VolumeOff } from '@/ds/icons'
import { watchLongPress } from '@/ds/watchLongPress'

import { ConfirmDialog } from './ConfirmDialog'
import { announceDeletedChat } from './DeletedChatNotice'
import { useChatApp } from './chatAppContext'
import { showActionFailed, showToast } from './toasts'
import { undoable } from './undoable'
import { type Translate, useI18n } from './useI18n'

function readShareLink(
  roomId: string,
  load: ((roomId: string) => Promise<string | null>) | undefined,
  setLink: (link: string | null) => void
): void {
  void load?.(roomId).then(link => {
    setLink(link)
    return link
  })
}

function copyShareLink(
  link: string,
  roomId: string,
  app: ChatApp,
  t: Translate
): void {
  const copied = navigator.clipboard.writeText(link).then(
    () => true,
    () => false
  )
  void copied.then(done => {
    if (done) {
      app.tracking.trackUiAction({
        name: 'room_link_copied',
        roomId,
        input: 'pointer'
      })
    }
    showToast({
      message: t(done ? 'info.linkCopied' : 'info.linkRefused'),
      isError: !done
    })
    return done
  })
}

export function RoomRowMenu({
  entry,
  onSelect,
  onLeft,
  loadShareLink,
  onCreateGroup
}: {
  entry: RoomListEntry
  onSelect: () => void
  onLeft: () => void
  loadShareLink?: (roomId: string) => Promise<string | null>
  onCreateGroup?: () => void
}): ReactElement {
  const { t } = useI18n()
  const theme = useTheme()
  const { app } = useChatApp()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [point, setPoint] = useState<{ top: number; left: number } | null>(null)
  const marker = useRef<HTMLSpanElement>(null)
  const isDirect = entry.room.kind === 'direct'
  const roomId = entry.room.id
  const loadLink = isDirect ? undefined : loadShareLink
  const [link, setLink] = useState<string | null>(null)
  useEffect(() => {
    const row = marker.current?.closest('li')
    if (!row) return
    const open = (event: MouseEvent): void => {
      event.preventDefault()
      setAnchor(null)
      setPoint({ top: event.clientY, left: event.clientX })
      readShareLink(roomId, loadLink, setLink)
    }
    row.addEventListener('contextmenu', open)
    const stopWatching = watchLongPress(row, point => {
      setAnchor(null)
      setPoint(point)
      readShareLink(roomId, loadLink, setLink)
    })
    return () => {
      row.removeEventListener('contextmenu', open)
      stopWatching()
    }
  }, [roomId, loadLink])
  const [isLeaving, setIsLeaving] = useState(false)
  const unread = isRoomUnread(entry.unread, entry.silentCount)
  const label = t('rooms.options', { name: entry.room.name })
  const tag = entry.tag ?? null
  const isMuted = entry.notificationLevel === 'none'
  const close = (): void => {
    setAnchor(null)
    setPoint(null)
  }
  const run = (action: Promise<Result<string>>): void => {
    close()
    void action.then(result => {
      if (!result.ok) showActionFailed(t, result.error)
      return result
    })
  }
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
          readShareLink(roomId, loadLink, setLink)
        }}
      >
        <Icon icon={Dots} size={14} />
      </IconAction>
      <MessageToolbarMenu
        anchor={anchor}
        point={point}
        placement="below"
        onClose={close}
        items={[
          {
            label: unread ? t('rooms.markRead') : t('rooms.markUnread'),
            icon: <Icon icon={unread ? Eye : EyeClosed} size={16} />,
            'data-testid': unread ? 'mark-read' : 'mark-unread',
            onClick: () => {
              run(
                !unread
                  ? app.rooms.markRoomAsUnread(entry.room.id, 'pointer')
                  : entry.room.isSpace
                    ? app.rooms.markSpaceAsRead(entry.room.id, 'pointer')
                    : app.rooms.markRoomAsRead(entry.room.id, 'pointer')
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
          ...(loadLink
            ? [
                {
                  label: t('chat.copyLink'),
                  icon: <Icon icon={Link} size={16} />,
                  'data-testid': 'row-copy-link',
                  isDisabled: link === null,
                  onClick: () => {
                    close()
                    if (link !== null) copyShareLink(link, roomId, app, t)
                  }
                }
              ]
            : []),
          ...(onCreateGroup
            ? [
                {
                  label: t('rooms.newGroup'),
                  icon: <Icon icon={Plus} size={16} />,
                  'data-testid': 'row-create-group',
                  onClick: () => {
                    close()
                    onCreateGroup()
                  }
                }
              ]
            : []),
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
        data-testid="delete-chat-confirm"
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
              announceDeletedChat(app, entry.room.id, t)
              onLeft()
            } else showActionFailed(t, result.error)
            return result
          })
        }}
      />
      <ConfirmDialog
        data-testid="leave-room-confirm"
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
          void undoable(
            t,
            t('undo.leave', { name: entry.room.name }),
            isPageClosing =>
              app.rooms.leaveRoom(entry.room.id, 'pointer', { isPageClosing })
          ).then(result => {
            if (result.ok) onLeft()
            else showActionFailed(t, result.error)
            return result
          })
        }}
      />
    </>
  )
}
