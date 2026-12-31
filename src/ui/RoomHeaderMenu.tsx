import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useNavigate, useSearchParams } from 'react-router'

import {
  Account,
  CalendarToday,
  Flag,
  Icon,
  Logout,
  Trash,
  Up
} from '@linagora/twake-icons'
import { Menu } from '@linagora/twake-mui'

import { type NotificationLevel } from '@/domain/notifications'
import { infoKindOf } from '@/domain/room'
import { IconAction } from '@/ds/IconAction/IconAction'
import { MoreVert } from '@/ds/icons'

import { ConfirmDialog } from './ConfirmDialog'
import { announceDeletedChat } from './DeletedChatNotice'
import { JumpToDate } from './JumpToDate'
import { ReasonDialog } from './ReasonDialog'
import {
  blockItem,
  contactItems,
  makeItem,
  muteItem,
  phoneItems,
  settle
} from './RoomHeaderMenuItems'
import { useChatApp } from './chatAppContext'
import { refreshAccount, roomListQuery } from './queries'
import { useIsReadOnly } from './takeOver'
import { showActionFailed, showToast } from './toasts'
import { undoable } from './undoable'
import { useI18n } from './useI18n'
import { useRoomNotificationLevel } from './useRoomNotificationLevel'
import { useSummarize, type SummarizeAction } from './useSummarize'
import { BEGINNING_DATE } from './useTimelineJumps'

export function RoomHeaderMenu({
  roomId,
  isDirect,
  peerId,
  name,
  notificationLevel,
  onOpenInfo,
  onOpenProfile,
  onSearch,
  assistant,
  assistantPanel,
  summarize,
  addContact
}: {
  roomId: string
  isDirect: boolean
  peerId: string | null
  name: string
  notificationLevel: NotificationLevel
  onOpenInfo: () => void
  onOpenProfile: (userId: string) => void
  onSearch?: () => void
  assistant?: { label: string; onClick: (() => void) | null } | null
  assistantPanel?: { label: string; onClick: () => void } | null
  summarize?: SummarizeAction | null
  addContact?: { label: string; onClick: () => void } | null
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey, userId: ownUserId } = useChatApp()
  const queryClient = useQueryClient()
  const { data: infoKind = infoKindOf(undefined, isDirect) } = useQuery({
    ...roomListQuery(app, accountKey),
    select: rooms =>
      infoKindOf(rooms.find(entry => entry.room.id === roomId)?.room, isDirect)
  })
  const navigate = useNavigate()
  const [, setSearchParams] = useSearchParams()
  const [dateAnchor, setDateAnchor] = useState<HTMLElement | null>(null)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [isOpen, setIsOpen] = useState(false)
  const [isMuted, setIsMuted] = useState(false)
  const [dialog, setDialog] = useState<
    'report' | 'block' | 'delete' | 'leave' | null
  >(null)
  const close = (): void => {
    setIsOpen(false)
  }
  const fail = (error: string | undefined): void => {
    showActionFailed(t, error, 'header-notice')
  }

  const item = makeItem(close)
  const isReadOnly = useIsReadOnly(roomId)
  const writes = <T,>(entries: T[]): T[] => (isReadOnly ? [] : entries)
  const summary = useSummarize(summarize, isOpen, close)

  const reportItem = item(
    'menu-report',
    Flag,
    t(isDirect ? 'header.report' : 'header.reportRoom'),
    () => {
      setDialog('report')
    }
  )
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
  const { level, choose } = useRoomNotificationLevel(roomId, notificationLevel)
  const mute = muteItem(item, t, isMuted, choose)
  const headerItems = phoneItems(
    item,
    t,
    onSearch,
    assistant,
    assistantPanel ?? undefined
  )
  const infoLabel = t(`info.title.${infoKind}`)
  const items = isDirect
    ? [
        ...headerItems,
        summary.line,
        ...contactItems(item, infoLabel, peerId, onOpenProfile, addContact),
        mute,
        ...jumpItems,
        ...writes([
          reportItem,
          blockItem(item, t, peerId, ownUserId, () => {
            setDialog('block')
          })
        ])
      ]
    : [
        ...headerItems,
        summary.line,
        ...jumpItems,
        ...writes([reportItem]),
        item('menu-room-info', Account, infoLabel, onOpenInfo),
        mute,
        ...writes([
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
        ])
      ]

  return (
    <>
      <IconAction
        label={t('info.more')}
        data-testid="header-more"
        aria-haspopup="menu"
        onClick={event => {
          setAnchor(event.currentTarget)
          setIsMuted(level === 'none')
          setIsOpen(true)
        }}
      >
        <Icon icon={MoreVert} />
      </IconAction>
      <Menu anchorEl={anchor} open={isOpen} onClose={close}>
        {items}
        {summary.submenu}
      </Menu>
      {summary.dialog}
      <JumpToDate
        roomId={roomId}
        anchor={dateAnchor}
        onClose={() => {
          setDateAnchor(null)
        }}
      />
      {dialog === 'report' ? (
        <ReasonDialog
          data-testid="report-room-dialog"
          title={t('info.reportTitle')}
          text={t('info.reportText')}
          label={t('chat.reportReason')}
          confirmLabel={t('chat.report')}
          onClose={() => {
            setDialog(null)
          }}
          onConfirm={reason => {
            void app.rooms.reportRoom(roomId, reason, 'pointer').then(result =>
              settle(
                result,
                () => {
                  showToast({
                    message: t('info.reported'),
                    testId: 'header-notice'
                  })
                },
                fail
              )
            )
          }}
        />
      ) : null}
      <ConfirmDialog
        data-testid="block-user-confirm"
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
            .then(result =>
              settle(
                result,
                () => void refreshAccount(queryClient, accountKey),
                fail
              )
            )
        }}
      />
      <ConfirmDialog
        data-testid="delete-chat-confirm"
        open={dialog === 'delete'}
        title={t('header.deleteTitle')}
        text={t('header.deleteText')}
        confirmLabel={t('header.deleteChat')}
        onClose={() => {
          setDialog(null)
        }}
        onConfirm={() => {
          void app.rooms.deleteChat(roomId, 'pointer').then(result =>
            settle(
              result,
              () => {
                announceDeletedChat(app, roomId, t)
                void navigate('/')
              },
              fail
            )
          )
        }}
      />
      <ConfirmDialog
        data-testid="leave-room-confirm"
        open={dialog === 'leave'}
        title={t('settings.leaveTitle', { name })}
        text={t('settings.leaveText')}
        confirmLabel={t('settings.leave')}
        onClose={() => {
          setDialog(null)
        }}
        onConfirm={() => {
          void undoable(t, t('undo.leave', { name }), isPageClosing =>
            app.rooms.leaveRoom(roomId, 'pointer', { isPageClosing })
          ).then(result => settle(result, () => void navigate('/'), fail))
        }}
      />
    </>
  )
}
