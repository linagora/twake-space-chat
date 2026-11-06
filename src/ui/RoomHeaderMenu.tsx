import { useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useNavigate, useSearchParams } from 'react-router'

import {
  Account,
  Assistant,
  CalendarToday,
  Flag,
  Forbidden,
  Icon,
  Logout,
  Magnifier,
  PersonAdd,
  Trash,
  Up
} from '@linagora/twake-icons'
import { Menu, Snackbar } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'
import { MenuAction } from '@/ds/MenuAction/MenuAction'
import { MoreVert } from '@/ds/icons'

import { ConfirmDialog } from './ConfirmDialog'
import { announceDeletedChat } from './DeletedChatNotice'
import { JumpToDate } from './JumpToDate'
import { ReasonDialog } from './ReasonDialog'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { refreshAccount } from './queries'
import { useI18n } from './useI18n'
import { BEGINNING_DATE } from './useTimelineHistory'

/**
 * The « … » of the header of a conversation (D186, trimmed by D231): Report,
 * Room info and Leave room; for a direct message the person's info, Report,
 * Block user (a direct message is deleted from the row menu of the chat
 * list only, workshop 2.4). The rest is in the info panel (D188). On a
 * phone, Search and the assistant come first (D473), and « Add to contacts »
 * follows the person's info in place of its banner (Dxxx).
 */
export function RoomHeaderMenu({
  roomId,
  isDirect,
  peerId,
  name,
  onOpenInfo,
  onOpenProfile,
  onSearch,
  assistant,
  addContact
}: {
  roomId: string
  isDirect: boolean
  peerId: string | null
  /** The room, or the other person of a direct message. */
  name: string
  /** Opens the info of the room (closed or not). */
  onOpenInfo: () => void
  onOpenProfile: (userId: string) => void
  /** On a phone, the buttons of the header that make room for the name (D473). */
  onSearch?: () => void
  /** Without `onClick`: the request waits for the others. */
  assistant?: { label: string; onClick: (() => void) | null } | null
  /** On a phone, the banner of a person not in the contacts (Dxxx). */
  addContact?: { label: string; onClick: () => void } | null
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
  const [isFailure, setIsFailure] = useState(false)
  const close = (): void => {
    setIsOpen(false)
  }
  const fail = (error: string | undefined): void => {
    setIsFailure(true)
    setNotice(t('chat.actionFailed', { reason: describeError(t, error) }))
  }

  const item = (
    testId: string,
    icon: Parameters<typeof Icon>[0]['icon'],
    label: string,
    onClick: (() => void) | null,
    isDestructive = false
  ): ReactElement => (
    <MenuAction
      key={testId}
      data-testid={testId}
      icon={<Icon icon={icon} />}
      label={label}
      isDestructive={isDestructive}
      disabled={!onClick}
      onClick={() => {
        close()
        onClick?.()
      }}
    />
  )

  // An item ChatPane hands over from the header on a phone, absent when null
  const handed = (
    testId: string,
    icon: Parameters<typeof Icon>[0]['icon'],
    action?: { label: string; onClick: (() => void) | null } | null
  ): ReactElement | null =>
    action ? item(testId, icon, action.label, action.onClick) : null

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
  const headerItems = [
    onSearch
      ? item('menu-search', Magnifier, t('info.search'), () => {
          // The closing menu gives the focus back to « … »: the field takes
          // it once that is done
          requestAnimationFrame(onSearch)
        })
      : null,
    handed('menu-invite-assistant', Assistant, assistant)
  ]
  const items = isDirect
    ? [
        ...headerItems,
        peerId
          ? item('menu-view-contact', Account, t('header.viewContact'), () => {
              onOpenProfile(peerId)
            })
          : null,
        handed('menu-add-contact', PersonAdd, addContact),
        ...jumpItems,
        reportItem,
        peerId && peerId !== ownUserId
          ? item('menu-block', Forbidden, t('header.blockUser'), () => {
              setDialog('block')
            })
          : null
      ]
    : [
        ...headerItems,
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
                if (result.ok) {
                  setIsFailure(false)
                  setNotice(t('info.reported'))
                } else fail(result.error)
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
            if (result.ok) {
              announceDeletedChat(roomId)
              void navigate('/')
            } else fail(result.error)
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
        // An error stays until closed (WCAG 2.2.1)
        autoHideDuration={isFailure ? null : 10_000}
        onClose={() => {
          setNotice(null)
        }}
      />
    </>
  )
}
