import { useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useNavigate, useSearchParams } from 'react-router'

import {
  Account,
  CalendarToday,
  Flag,
  Forbidden,
  Icon,
  Logout,
  Trash,
  Up
} from '@linagora/twake-icons'
import { Menu, Snackbar } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'
import { MenuAction } from '@/ds/MenuAction/MenuAction'
import { MoreVert, Videocam } from '@/ds/icons'

import { ConfirmDialog } from './ConfirmDialog'
import { JumpToDate } from './JumpToDate'
import { ReasonDialog } from './ReasonDialog'
import { usePreCall } from './calls/CallEntry'
import { useCall } from './calls/useCall'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { refreshAccount } from './queries'
import { useI18n } from './useI18n'
import { BEGINNING_DATE } from './useTimelineHistory'

/**
 * The « … » of the header of a conversation (D186, trimmed by D231): Report,
 * Room info and Leave room; for a direct message the person's info, Report,
 * Block user and Delete chat. The rest is in the info panel (D188).
 */
export function RoomHeaderMenu({
  roomId,
  isDirect,
  peerId,
  name,
  canCall,
  mayStartCall,
  onOpenInfo,
  onOpenProfile
}: {
  roomId: string
  isDirect: boolean
  peerId: string | null
  /** The room, or the other person of a direct message. */
  name: string
  /** The room takes calls (not the assistant, not a space). */
  canCall: boolean
  /** The user may start one: a call going on can always be joined. */
  mayStartCall: boolean
  /** Opens the info of the room (closed or not). */
  onOpenInfo: () => void
  onOpenProfile: (userId: string) => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey, userId: ownUserId } = useChatApp()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [, setSearchParams] = useSearchParams()
  const [dateAnchor, setDateAnchor] = useState<HTMLElement | null>(null)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [isOpen, setIsOpen] = useState(false)
  const [dialog, setDialog] = useState<
    'report' | 'block' | 'delete' | 'leave' | null
  >(null)
  const [notice, setNotice] = useState<string | null>(null)
  const close = (): void => {
    setIsOpen(false)
  }
  const fail = (error: string | undefined): void => {
    setNotice(t('chat.actionFailed', { reason: describeError(t, error) }))
  }

  const call = useCall(roomId)
  const preCall = usePreCall(roomId, isDirect, (call?.peopleCount ?? 0) > 0)

  const item = (
    testId: string,
    icon: Parameters<typeof Icon>[0]['icon'],
    label: string,
    onClick: () => void,
    isDestructive = false
  ): ReactElement => (
    <MenuAction
      key={testId}
      data-testid={testId}
      icon={<Icon icon={icon} />}
      label={label}
      isDestructive={isDestructive}
      onClick={() => {
        close()
        onClick()
      }}
    />
  )

  // A channel starts its call here (D197); a direct message has its button
  const callItem =
    !isDirect &&
    canCall &&
    call !== null &&
    !call.isJoined &&
    (mayStartCall || call.peopleCount > 0)
      ? item('menu-video-call', Videocam, t('header.videoCall'), preCall.open)
      : null
  const reportItem = item(
    'menu-report',
    Flag,
    t(isDirect ? 'header.report' : 'header.reportRoom'),
    () => {
      setDialog('report')
    }
  )
  // The conversation reads back to a day, or to its first message
  const jumpItems = [
    item('menu-jump-to-date', CalendarToday, t('info.jumpToDate'), () => {
      setDateAnchor(anchor)
    }),
    item('menu-jump-to-start', Up, t('info.jumpToStart'), () => {
      app.tracking.trackUiAction({
        name: 'room_start_jumped',
        roomId,
        input: 'pointer'
      })
      setSearchParams({ date: BEGINNING_DATE })
    })
  ]
  const items = isDirect
    ? [
        peerId
          ? item('menu-view-contact', Account, t('header.viewContact'), () => {
              onOpenProfile(peerId)
            })
          : null,
        ...jumpItems,
        reportItem,
        peerId && peerId !== ownUserId
          ? item('menu-block', Forbidden, t('header.blockUser'), () => {
              setDialog('block')
            })
          : null,
        item(
          'menu-delete-chat',
          Trash,
          t('header.deleteChat'),
          () => {
            setDialog('delete')
          },
          true
        )
      ]
    : [
        callItem,
        ...jumpItems,
        reportItem,
        item('menu-room-info', Account, t('header.roomInfo'), onOpenInfo),
        item('menu-delete-chat', Trash, t('header.deleteChat'), () => {
          setDialog('delete')
        }),
        item(
          'menu-leave',
          Logout,
          t('header.leave'),
          () => {
            setDialog('leave')
          },
          true
        )
      ]

  return (
    <>
      <IconAction
        label={t('info.more')}
        data-testid="header-more"
        aria-haspopup="menu"
        onClick={event => {
          setAnchor(event.currentTarget)
          setIsOpen(true)
        }}
      >
        <Icon icon={MoreVert} />
      </IconAction>
      <Menu anchorEl={anchor} open={isOpen} onClose={close}>
        {items}
      </Menu>
      {preCall.dialog}
      <JumpToDate
        roomId={roomId}
        anchor={dateAnchor}
        onClose={() => {
          setDateAnchor(null)
        }}
      />
      {dialog === 'report' ? (
        <ReasonDialog
          title={t('info.reportTitle')}
          text={t('info.reportText')}
          label={t('chat.reportReason')}
          confirmLabel={t('chat.report')}
          onClose={() => {
            setDialog(null)
          }}
          onConfirm={reason => {
            void app.rooms
              .reportRoom(roomId, reason, 'pointer')
              .then(result => {
                if (result.ok) setNotice(t('info.reported'))
                else fail(result.error)
                return result
              })
          }}
        />
      ) : null}
      <ConfirmDialog
        open={dialog === 'block'}
        title={t('header.blockTitle', { name })}
        text={t('header.blockText')}
        confirmLabel={t('header.block')}
        onClose={() => {
          setDialog(null)
        }}
        onConfirm={() => {
          void app.members
            .ignorePerson(peerId ?? '', true, 'pointer')
            .then(result => {
              if (result.ok) void refreshAccount(queryClient, accountKey)
              else fail(result.error)
              return result
            })
        }}
      />
      <ConfirmDialog
        open={dialog === 'delete'}
        title={t('header.deleteTitle')}
        text={t('header.deleteText')}
        confirmLabel={t('header.deleteChat')}
        onClose={() => {
          setDialog(null)
        }}
        onConfirm={() => {
          void app.rooms.deleteChat(roomId, 'pointer').then(result => {
            if (result.ok) void navigate('/')
            else fail(result.error)
            return result
          })
        }}
      />
      <ConfirmDialog
        open={dialog === 'leave'}
        title={t('settings.leaveTitle', { name })}
        text={t('settings.leaveText')}
        confirmLabel={t('settings.leave')}
        onClose={() => {
          setDialog(null)
        }}
        onConfirm={() => {
          void app.rooms.leaveRoom(roomId, 'pointer').then(result => {
            if (result.ok) void navigate('/')
            else fail(result.error)
            return result
          })
        }}
      />
      <Snackbar
        open={notice !== null}
        message={notice}
        data-testid="header-notice"
        autoHideDuration={10_000}
        onClose={() => {
          setNotice(null)
        }}
      />
    </>
  )
}
