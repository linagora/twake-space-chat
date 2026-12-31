import { useState, type ComponentProps, type ReactElement } from 'react'

import {
  Check,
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
import { isRoomUnread } from '@/domain/readState'
import { type Result } from '@/domain/result'
import { MessageToolbarMenu } from '@/ds/MessageToolbar/MessageToolbar'
import { VolumeOff } from '@/ds/icons'

import { ConfirmDialog } from './ConfirmDialog'
import { announceDeletedChat } from './DeletedChatNotice'
import { useChatApp } from './chatAppContext'
import { showActionFailed, showToast } from './toasts'
import { undoable } from './undoable'
import { type Translate, useI18n } from './useI18n'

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

export interface RoomRowMenuProps {
  entry: RoomListEntry
  onSelect: () => void
  onLeft: () => void
  loadShareLink?: (roomId: string) => Promise<string | null>
  onCreateGroup?: () => void
}

type Item = ComponentProps<typeof MessageToolbarMenu>['items'][number]

function stateItems(
  entry: RoomListEntry,
  app: ChatApp,
  t: Translate,
  run: (action: Promise<Result<string>>) => void
): Item[] {
  const unread = isRoomUnread(entry.unread, entry.silentCount)
  const isPinned = entry.tag === 'favourite'
  const isMuted = entry.notificationLevel === 'none'
  return [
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
      label: isPinned ? t('rooms.unpin') : t('rooms.pin'),
      icon: <Icon icon={Pin} size={16} />,
      'data-testid': 'toggle-favourite',
      onClick: () => {
        run(
          app.rooms.setRoomTag(
            entry.room.id,
            isPinned ? null : 'favourite',
            'pointer'
          )
        )
      }
    }
  ]
}

function linkItem(
  link: string | null,
  t: Translate,
  onClick: () => void
): Item {
  return {
    label: t('chat.copyLink'),
    icon: <Icon icon={Link} size={16} />,
    'data-testid': 'row-copy-link',
    isDisabled: link === null,
    onClick
  }
}

function newGroupItem(t: Translate, onClick: () => void): Item {
  return {
    label: t('rooms.newGroup'),
    icon: <Icon icon={Plus} size={16} />,
    'data-testid': 'row-create-group',
    onClick
  }
}

function LeaveDialogs({
  entry,
  isOpen,
  onClose,
  onLeft
}: {
  entry: RoomListEntry
  isOpen: boolean
  onClose: () => void
  onLeft: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const isDirect = entry.room.kind === 'direct'
  return (
    <>
      <ConfirmDialog
        data-testid="delete-chat-confirm"
        open={isOpen && isDirect}
        title={t('header.deleteTitle')}
        text={t('header.deleteText')}
        confirmLabel={t('header.deleteChat')}
        onClose={() => {
          onClose()
        }}
        onConfirm={() => {
          onClose()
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
        open={isOpen && !isDirect}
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
          onClose()
        }}
        onConfirm={() => {
          onClose()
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

export function RoomRowMenuPanel({
  entry,
  onSelect,
  onLeft,
  onCreateGroup,
  anchor,
  point,
  link,
  hasLink,
  close
}: RoomRowMenuProps & {
  anchor: HTMLElement | null
  point: { top: number; left: number } | null
  link: string | null
  hasLink: boolean
  close: () => void
}): ReactElement {
  const { t } = useI18n()
  const theme = useTheme()
  const { app } = useChatApp()
  const isDirect = entry.room.kind === 'direct'
  const roomId = entry.room.id
  const [isLeaving, setIsLeaving] = useState(false)
  const run = (action: Promise<Result<string>>): void => {
    close()
    void action.then(result => {
      if (!result.ok) showActionFailed(t, result.error)
      return result
    })
  }
  return (
    <>
      <MessageToolbarMenu
        anchor={anchor}
        point={point}
        placement="below"
        onClose={close}
        items={[
          ...stateItems(entry, app, t, run),
          {
            label: t('rooms.select'),
            icon: <Icon icon={Check} size={16} />,
            'data-testid': 'select-rooms',
            onClick: onSelect
          },
          ...(hasLink
            ? [
                linkItem(link, t, () => {
                  close()
                  if (link !== null) copyShareLink(link, roomId, app, t)
                })
              ]
            : []),
          ...(onCreateGroup
            ? [
                newGroupItem(t, () => {
                  close()
                  onCreateGroup()
                })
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
      <LeaveDialogs
        entry={entry}
        isOpen={isLeaving}
        onClose={() => {
          setIsLeaving(false)
        }}
        onLeft={onLeft}
      />
    </>
  )
}
