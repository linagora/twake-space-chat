import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import {
  Account,
  Ai,
  Bell,
  CalendarToday,
  Comment,
  Flag,
  Forbidden,
  Icon,
  Image,
  Link,
  Logout,
  Next,
  PersonAdd,
  Trash
} from '@linagora/twake-icons'
import {
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Snackbar
} from '@linagora/twake-mui'

import { type NotificationLevel } from '@/domain/notifications'
import { roomLink } from '@/domain/permalink'
import { isRoomOwner } from '@/domain/roomManagement'
import { IconAction } from '@/ds/IconAction/IconAction'
import { MenuAction } from '@/ds/MenuAction/MenuAction'
import { MoreVert, NotificationsOff, Videocam } from '@/ds/icons'

import { ConfirmDialog } from './ConfirmDialog'
import { JumpToDate } from './JumpToDate'
import { ReasonDialog } from './ReasonDialog'
import { usePreCall } from './calls/CallEntry'
import { useCall } from './calls/useCall'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import {
  addressBookQuery,
  chatKeys,
  membersQuery,
  permissionsQuery,
  refreshAccount
} from './queries'
import { useCopy } from './useCopy'
import { useI18n } from './useI18n'
import { useMyBot } from './useMyBot'

const LEVELS: readonly NotificationLevel[] = ['all', 'mentions', 'none']
const LEVEL_ICONS = {
  all: Bell,
  mentions: Comment,
  none: NotificationsOff
} as const satisfies Record<NotificationLevel, unknown>

type Open = 'main' | 'more' | 'level' | null

/**
 * The « … » of the header of a conversation (D186): the actions of the room
 * or of the person of a direct message, with « More » for the rare ones.
 */
export function RoomHeaderMenu({
  roomId,
  isDirect,
  peerId,
  name,
  notificationLevel,
  canCall,
  mayStartCall,
  isEncrypted,
  onOpenInfo,
  onOpenMedia,
  onOpenProfile
}: {
  roomId: string
  isDirect: boolean
  peerId: string | null
  /** The room, or the other person of a direct message. */
  name: string
  notificationLevel: NotificationLevel
  /** The room takes calls (not the assistant, not a space). */
  canCall: boolean
  /** The user may start one: a call going on can always be joined. */
  mayStartCall: boolean
  isEncrypted: boolean
  /** Opens the info of the room (closed or not). */
  onOpenInfo: () => void
  onOpenMedia: () => void
  onOpenProfile: (userId: string) => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey, userId: ownUserId } = useChatApp()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { copy } = useCopy()
  const myBot = useMyBot()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [open, setOpen] = useState<Open>(null)
  const [dateAnchor, setDateAnchor] = useState<HTMLElement | null>(null)
  const [dialog, setDialog] = useState<
    'report' | 'block' | 'delete' | 'leave' | null
  >(null)
  const [notice, setNotice] = useState<string | null>(null)
  const close = (): void => {
    setOpen(null)
  }
  const fail = (error: string | undefined): void => {
    setNotice(t('chat.actionFailed', { reason: describeError(t, error) }))
  }

  const call = useCall(roomId)
  const preCall = usePreCall(roomId, isDirect, (call?.peopleCount ?? 0) > 0)
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  const { data: members = [] } = useQuery(membersQuery(app, accountKey, roomId))
  // As the info of the room offers it today (D27): never in an encrypted room
  const canInviteAssistant =
    !isDirect &&
    !isEncrypted &&
    myBot !== null &&
    app.assistant.inviteMyAssistant !== null &&
    permissions !== undefined &&
    isRoomOwner(permissions) &&
    !members.some(member => member.userId === myBot.userId)

  const { data: addressBook = [] } = useQuery(addressBookQuery(app, accountKey))
  const contactId = addressBook.find(
    contact => contact.userId === peerId
  )?.contactId
  const mayChangeContacts =
    isDirect &&
    peerId !== null &&
    peerId !== ownUserId &&
    app.contacts.addContact !== null

  const setLevel = useMutation({
    mutationFn: (level: NotificationLevel) =>
      app.rooms.setNotificationLevel(roomId, level, 'pointer'),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: chatKeys.chatView(accountKey, roomId)
      })
  })
  const changeContact = useMutation({
    mutationFn: () =>
      contactId
        ? (app.contacts.removeContact?.(contactId, 'pointer') ??
          Promise.resolve(null))
        : (app.contacts.addContact?.(
            { userId: peerId ?? '', displayName: name },
            'pointer'
          ) ?? Promise.resolve(null)),
    onSuccess: result => {
      if (result?.ok === false) fail(result.error)
      else {
        void queryClient.invalidateQueries({
          queryKey: addressBookQuery(app, accountKey).queryKey
        })
      }
    }
  })
  const inviteAssistant = useMutation({
    mutationFn: async () => {
      const result = await app.assistant.inviteMyAssistant?.(roomId, 'pointer')
      if (!result?.ok) throw new Error(result?.error ?? 'no_assistant')
    },
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: chatKeys.members(accountKey, roomId)
      }),
    onError: error => {
      fail(error.message)
    }
  })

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
  const submenu = (
    testId: string,
    icon: Parameters<typeof Icon>[0]['icon'],
    label: string,
    target: 'more' | 'level'
  ): ReactElement => (
    <MenuAction
      key={testId}
      data-testid={testId}
      hasSubmenu
      icon={<Icon icon={icon} />}
      label={label}
      trailing={<Icon icon={Next} />}
      onClick={() => {
        setOpen(target)
      }}
    />
  )

  const callItem =
    canCall &&
    call !== null &&
    !call.isJoined &&
    (mayStartCall || call.peopleCount > 0)
      ? item('menu-video-call', Videocam, t('header.videoCall'), preCall.open)
      : null
  const mainItems = isDirect
    ? [
        peerId
          ? item('menu-view-contact', Account, t('header.viewContact'), () => {
              onOpenProfile(peerId)
            })
          : null,
        submenu('menu-notifications', Bell, t('header.notifications'), 'level'),
        callItem,
        mayChangeContacts
          ? item(
              'menu-contact',
              PersonAdd,
              t(contactId ? 'header.removeContact' : 'header.addContact'),
              () => {
                changeContact.mutate()
              }
            )
          : null,
        item('menu-medias', Image, t('header.medias'), onOpenMedia),
        submenu('menu-more', MoreVert, t('header.more'), 'more')
      ]
    : [
        item('menu-room-info', Account, t('header.roomInfo'), onOpenInfo),
        submenu('menu-notifications', Bell, t('header.notifications'), 'level'),
        callItem,
        item('menu-medias', Image, t('header.medias'), onOpenMedia),
        item('menu-jump-to-date', CalendarToday, t('info.jumpToDate'), () => {
          setDateAnchor(anchor)
        }),
        item('menu-share-link', Link, t('info.shareLink'), () => {
          app.tracking.trackUiAction({
            name: 'room_link_copied',
            roomId,
            input: 'pointer'
          })
          void copy(roomLink(window.location.origin, roomId)).then(done => {
            setNotice(done ? t('info.linkCopied') : t('info.linkRefused'))
            return done
          })
        }),
        canInviteAssistant
          ? item('menu-invite-assistant', Ai, t('assistant.invite'), () => {
              inviteAssistant.mutate()
            })
          : null,
        submenu('menu-more', MoreVert, t('header.more'), 'more')
      ]
  const moreItems = isDirect
    ? [
        item('menu-report', Flag, t('header.report'), () => {
          setDialog('report')
        }),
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
        item('menu-report', Flag, t('header.reportRoom'), () => {
          setDialog('report')
        }),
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
          setOpen('main')
        }}
      >
        <Icon icon={MoreVert} />
      </IconAction>
      <Menu anchorEl={anchor} open={open === 'main'} onClose={close}>
        {mainItems}
      </Menu>
      <Menu anchorEl={anchor} open={open === 'more'} onClose={close}>
        {moreItems}
      </Menu>
      <Menu anchorEl={anchor} open={open === 'level'} onClose={close}>
        {LEVELS.map(level => (
          <MenuItem
            key={level}
            data-testid={`level-${level}`}
            role="menuitemradio"
            aria-checked={level === notificationLevel}
            selected={level === notificationLevel}
            onClick={() => {
              close()
              setLevel.mutate(level)
            }}
          >
            <ListItemIcon>
              <Icon icon={LEVEL_ICONS[level]} />
            </ListItemIcon>
            <ListItemText
              primary={t(`info.levelChoice.${level}`)}
              secondary={t(`info.levelHelp.${level}`)}
            />
          </MenuItem>
        ))}
      </Menu>
      {preCall.dialog}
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
      <JumpToDate
        roomId={roomId}
        anchor={dateAnchor}
        onClose={() => {
          setDateAnchor(null)
        }}
        onJumped={() => undefined}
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
