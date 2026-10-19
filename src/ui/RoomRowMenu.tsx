import { useState, type ReactElement } from 'react'

import {
  CheckSquare,
  Dots,
  Down,
  Eye,
  EyeClosed,
  Icon,
  Logout,
  Star,
  StarOutline,
  Trash,
  Up
} from '@linagora/twake-icons'
import { Alert, Snackbar } from '@linagora/twake-mui'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { isUnread, type RoomTag } from '@/domain/readState'
import { type Result } from '@/domain/result'
import { IconAction } from '@/ds/IconAction/IconAction'
import { MessageToolbarMenu } from '@/ds/MessageToolbar/MessageToolbar'

import { ConfirmDialog } from './ConfirmDialog'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { useI18n } from './useI18n'

/**
 * Read or unread, favourite, low priority, select, leave (delete for a direct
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
  const { app } = useChatApp()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [isLeaving, setIsLeaving] = useState(false)
  const unread = isUnread(entry.unread)
  // A direct message is deleted, never left: leaving is for groups (D225)
  const isDirect = entry.room.kind === 'direct'
  const label = t('rooms.options', { name: entry.room.name })
  const tag = entry.tag ?? null
  const run = (action: Promise<Result<string>>): void => {
    setAnchor(null)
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
      <IconAction
        size="small"
        label={label}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        data-testid="room-row-menu"
        data-open={anchor !== null}
        onClick={event => {
          setAnchor(event.currentTarget)
        }}
      >
        <Icon icon={Dots} size={14} />
      </IconAction>
      <MessageToolbarMenu
        anchor={anchor}
        placement="below"
        onClose={() => {
          setAnchor(null)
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
            label:
              tag === 'favourite'
                ? t('rooms.removeFavourite')
                : t('rooms.addFavourite'),
            icon: (
              <Icon icon={tag === 'favourite' ? StarOutline : Star} size={16} />
            ),
            'data-testid': 'toggle-favourite',
            onClick: () => {
              toggleTag('favourite')
            }
          },
          {
            label:
              tag === 'low_priority'
                ? t('rooms.removeLowPriority')
                : t('rooms.addLowPriority'),
            icon: <Icon icon={tag === 'low_priority' ? Up : Down} size={16} />,
            'data-testid': 'toggle-low-priority',
            onClick: () => {
              toggleTag('low_priority')
            }
          },
          {
            label: t('rooms.select'),
            icon: <Icon icon={CheckSquare} size={16} />,
            'data-testid': 'select-rooms',
            onClick: onSelect
          },
          {
            label: t(isDirect ? 'header.deleteChat' : 'settings.leave'),
            icon: <Icon icon={isDirect ? Trash : Logout} size={16} />,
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
            if (result.ok) onLeft()
            else setFailure(result.error)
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
      <Snackbar
        open={failure !== null}
        autoHideDuration={6000}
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
      </Snackbar>
    </>
  )
}
