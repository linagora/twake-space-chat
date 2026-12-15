import { useMutation, useQuery } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useMatch, useNavigate, useSearchParams } from 'react-router'

import { SdkProvider, TwakeBar } from '@linagora/twake-bar'
import {
  Account,
  Bell,
  Comment,
  Discuss,
  Icon,
  Logout,
  Peoples,
  Profile,
  Setting
} from '@linagora/twake-icons'
import {
  Dialog,
  DialogContent,
  Divider,
  ListItemIcon,
  Menu,
  MenuItem,
  Typography,
  useMediaQuery,
  useTheme
} from '@linagora/twake-mui'
import { type Sdk } from '@linagora/twake-sdk'

import { APP_VERSION } from '@/app/config'
import { useSession } from '@/app/session'
import { computeTotalUnread } from '@/domain/readState'
import { safeDecode } from '@/domain/safeDecode'
import { AppBar } from '@/ds/AppBar/AppBar'
import { BottomNav } from '@/ds/BottomNav/BottomNav'
import { ChatShell, type ChatShellProps } from '@/ds/ChatShell/ChatShell'
import { Stack } from '@/ds/Stack/Stack'
import { MiniPlayer } from '@/ds/VideoPreview/MiniPlayer'
import {
  BellFilled,
  DiscussFilled,
  PeoplesFilled,
  SettingFilled
} from '@/ds/icons'

import { AccountMenuItems, SignOutAllItem } from './AccountsSettings'
import { AddAccountDialog } from './AddAccountDialog'
import { ClosableDialogTitle } from './ClosableDialogTitle'
import { FeedbackButton } from './FeedbackButton'
import { OfflineBanner } from './OfflineBanner'
import { PersonAvatar } from './PersonAvatar'
import { PersonalizeDialog } from './PersonalizeDialog'
import { QuickSwitcher } from './QuickSwitcher'
import { ShortcutsDialog } from './ShortcutsDialog'
import { addOtherAccounts, useAccountsUnread } from './accounts'
import { useCallRoomId } from './calls/useCall'
import { useNotePlacement } from './calls/useNotePlacement'
import { useChatApp } from './chatAppContext'
import { FloatingCall, PipCall, StatusDialog } from './lazyPanels'
import { ownProfileQuery, roomListQuery } from './queries'
import { useI18n } from './useI18n'
import { usePerson } from './usePerson'

export function useOwnProfile(): { name: string; mxcUrl: string | null } {
  const { app, accountKey, userId } = useChatApp()
  const profile = useQuery(ownProfileQuery(app, accountKey)).data
  const person = usePerson(userId)
  return {
    name: profile?.name ?? person?.displayName ?? userId,
    mxcUrl: profile?.avatarUrl ?? person?.avatarUrl ?? null
  }
}

const CHAT_APP = {
  slug: 'chat',
  name: 'Twake Chat',
  icon: '/twake-chat-icon.svg',
  textIcon: '/twake-chat-text.svg'
}

function PlatformBar({
  platform,
  onLogOut
}: {
  platform: Sdk
  onLogOut: () => void
}): ReactElement {
  return (
    <SdkProvider client={platform}>
      <TwakeBar
        app={CHAT_APP}
        onLogOut={onLogOut}
        slots={{ right: <FeedbackButton /> }}
      />
    </SdkProvider>
  )
}

function useIsActivity(): boolean {
  const onActivity = useMatch('/activity') !== null
  const onRoomActivity = useMatch('/rooms/:roomId/activity') !== null
  return onActivity || onRoomActivity
}

function FrameBottomNav(): ReactElement {
  const { t } = useI18n()
  const { app, userId, accountKey } = useChatApp()
  const navigate = useNavigate()
  const isSettings = useMatch('/settings/*') !== null
  const openRoom = useMatch('/rooms/:roomId/*')?.params.roomId
  const isNarrow = useMediaQuery(useTheme().breakpoints.down('md'))
  const tabBase = openRoom && !isNarrow ? `/rooms/${openRoom}` : ''
  const onContacts = useMatch('/contacts') !== null
  const onRoomContacts = useMatch('/rooms/:roomId/contacts') !== null
  const isContacts = onContacts || onRoomContacts
  const isActivity = useIsActivity()
  const { data: entries = [] } = useQuery(roomListQuery(app, accountKey))
  const own = computeTotalUnread(entries.map(entry => entry.unread))
  const mentionCount = addOtherAccounts(
    own,
    useAccountsUnread(),
    userId
  ).mentionCount
  return (
    <BottomNav
      items={[
        {
          key: 'contacts',
          icon: <Icon icon={Peoples} />,
          selectedIcon: <Icon icon={PeoplesFilled} />,
          label: t('frame.contacts'),
          isSelected: isContacts,
          'data-testid': 'nav-contacts',
          onClick: () => {
            app.tracking.trackUiAction({
              name: 'app_frame_used',
              target: 'contacts',
              input: 'pointer'
            })
            void navigate(`${tabBase}/contacts`)
          }
        },
        {
          key: 'activity',
          icon: <Icon icon={Bell} />,
          selectedIcon: <Icon icon={BellFilled} />,
          label: t('activity.title'),
          isSelected: isActivity,
          badge: {
            count: mentionCount,
            label: t('activity.mentionCount', {
              smart_count: mentionCount
            }),
            isAlert: true
          },
          'data-testid': 'nav-activity',
          onClick: () => {
            app.tracking.trackUiAction({
              name: 'app_frame_used',
              target: 'activity',
              input: 'pointer'
            })
            void navigate(`${tabBase}/activity`)
          }
        },
        {
          key: 'chat',
          icon: <Icon icon={Discuss} />,
          selectedIcon: <Icon icon={DiscussFilled} />,
          label: t('frame.chat'),
          isSelected: !isSettings && !isContacts && !isActivity,
          badge: {
            count: own.unreadCount,
            label: t('rooms.unread', { smart_count: own.unreadCount })
          },
          'data-testid': 'nav-chat',
          onClick: () => {
            app.tracking.trackUiAction({
              name: 'app_frame_used',
              target: 'discussions',
              input: 'pointer'
            })
            void navigate(tabBase || '/')
          }
        },
        {
          key: 'settings',
          icon: <Icon icon={Setting} />,
          selectedIcon: <Icon icon={SettingFilled} />,
          label: t('rooms.settings'),
          isSelected: isSettings,
          'data-testid': 'open-settings',
          onClick: () => {
            app.tracking.trackUiAction({
              name: 'settings_opened',
              what: 'screen',
              input: 'pointer'
            })
            void navigate('/settings')
          }
        }
      ]}
    />
  )
}

function HelpMenu({
  anchor,
  onClose,
  contactSupport
}: {
  anchor: HTMLElement | null
  onClose: () => void
  contactSupport: { isPending: boolean; isError: boolean; mutate: () => void }
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false)
  const [isAboutOpen, setIsAboutOpen] = useState(false)
  return (
    <>
      <Menu anchorEl={anchor} open={anchor !== null} onClose={onClose}>
        <MenuItem
          data-testid="help-shortcuts"
          onClick={() => {
            onClose()
            app.tracking.trackUiAction({
              name: 'shortcuts_opened',
              source: 'help_menu',
              input: 'pointer'
            })
            setIsShortcutsOpen(true)
          }}
        >
          {t('help.shortcuts')}
        </MenuItem>
        <MenuItem
          data-testid="help-contact-support"
          disabled={!app.settings.openSupport || contactSupport.isPending}
          onClick={() => {
            contactSupport.mutate()
          }}
        >
          {t('settings.contactSupport')}
        </MenuItem>
        {contactSupport.isError ? (
          <Stack paddingX={2} paddingY={1}>
            <Typography role="alert" variant="body2" color="error">
              {t('settings.contactSupportFailed')}
            </Typography>
          </Stack>
        ) : null}
        <MenuItem
          data-testid="help-about"
          onClick={() => {
            onClose()
            setIsAboutOpen(true)
          }}
        >
          {t('settings.about')}
        </MenuItem>
      </Menu>
      {isShortcutsOpen ? (
        <ShortcutsDialog
          onClose={() => {
            setIsShortcutsOpen(false)
          }}
        />
      ) : null}
      <Dialog
        data-testid="about-dialog"
        open={isAboutOpen}
        size="small"
        aria-labelledby="about-title"
        onClose={() => {
          setIsAboutOpen(false)
        }}
      >
        <ClosableDialogTitle
          id="about-title"
          onClose={() => {
            setIsAboutOpen(false)
          }}
        >
          {t('app.name')}
        </ClosableDialogTitle>
        <DialogContent>
          <Stack paddingBottom={3}>
            <Typography data-testid="about-version">
              {t('rooms.version', { version: APP_VERSION })}
            </Typography>
          </Stack>
        </DialogContent>
      </Dialog>
    </>
  )
}

function AccountMenu({
  anchor,
  name,
  onClose
}: {
  anchor: HTMLElement | null
  name: string
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, userId } = useChatApp()
  const { signOut } = useSession()
  const [, setSearchParams] = useSearchParams()
  const match = useMatch('/rooms/:roomId')
  const roomId = match?.params.roomId ? safeDecode(match.params.roomId) : null
  const [isStatusOpen, setIsStatusOpen] = useState(false)
  const [isAddingAccount, setIsAddingAccount] = useState(false)
  return (
    <>
      <Menu anchorEl={anchor} open={anchor !== null} onClose={onClose}>
        <MenuItem aria-disabled data-testid="account-identity">
          <ListItemIcon>
            <Icon icon={Account} />
          </ListItemIcon>
          <Typography variant="body2" noWrap>
            {t('rooms.account', { name })}
          </Typography>
        </MenuItem>
        <Divider />
        <AccountMenuItems
          onClose={onClose}
          onAdd={() => {
            setIsAddingAccount(true)
          }}
        />
        <Divider />
        <MenuItem
          data-testid="open-my-profile"
          disabled={roomId === null}
          onClick={() => {
            onClose()
            if (roomId === null) return
            app.profile.trackProfileOpened(roomId, 'account_menu', 'pointer')
            setSearchParams({ user: userId })
          }}
        >
          <ListItemIcon>
            <Icon icon={Profile} />
          </ListItemIcon>
          {t('frame.myProfile')}
        </MenuItem>
        {app.profile.setStatus ? (
          <MenuItem
            data-testid="set-my-status"
            onClick={() => {
              onClose()
              setIsStatusOpen(true)
            }}
          >
            <ListItemIcon>
              <Icon icon={Comment} />
            </ListItemIcon>
            {t('status.set')}
          </MenuItem>
        ) : null}
        <MenuItem
          data-testid="account-sign-out"
          onClick={() => {
            onClose()
            void signOut()
          }}
        >
          <ListItemIcon>
            <Icon icon={Logout} />
          </ListItemIcon>
          {t('rooms.signOut')}
        </MenuItem>
        <SignOutAllItem onClose={onClose} />
      </Menu>
      {isAddingAccount ? (
        <AddAccountDialog
          onClose={() => {
            setIsAddingAccount(false)
          }}
        />
      ) : null}
      {isStatusOpen ? (
        <StatusDialog
          onClose={() => {
            setIsStatusOpen(false)
          }}
        />
      ) : null}
    </>
  )
}

interface LocalBarMenus {
  help: HTMLElement | null
  setHelp: (anchor: HTMLElement | null) => void
  account: HTMLElement | null
  setAccount: (anchor: HTMLElement | null) => void
  contactSupport: {
    isPending: boolean
    isError: boolean
    mutate: () => void
    reset: () => void
  }
}

function useLocalBarMenus(): LocalBarMenus {
  const { app } = useChatApp()
  const navigate = useNavigate()
  const [help, setHelp] = useState<HTMLElement | null>(null)
  const [account, setAccount] = useState<HTMLElement | null>(null)
  const contactSupport = useMutation({
    mutationFn: async () => {
      const result = await app.settings.openSupport?.('pointer')
      if (!result?.ok) throw new Error(result?.error ?? 'no_support')
      return result.roomId
    },
    onSuccess: roomId => {
      setHelp(null)
      void navigate(`/rooms/${encodeURIComponent(roomId)}`)
    }
  })
  return { help, setHelp, account, setAccount, contactSupport }
}

function LocalAppBar({ menus }: { menus: LocalBarMenus }): ReactElement {
  const { t } = useI18n()
  const { app, userId } = useChatApp()
  const { name, mxcUrl } = useOwnProfile()
  let elsewhere = 0
  for (const [other, waiting] of useAccountsUnread()) {
    if (other !== userId) elsewhere += waiting.unreadCount
  }
  return (
    <AppBar
      feedback={<FeedbackButton />}
      labels={{
        help: t('frame.help'),
        apps: t('frame.apps'),
        appsUnavailable: t('frame.appsUnavailable'),
        account:
          elsewhere > 0
            ? t('frame.otherAccountsUnread', { smart_count: elsewhere })
            : t('frame.account')
      }}
      hasUnreadElsewhere={elsewhere > 0}
      onHelp={event => {
        app.tracking.trackUiAction({
          name: 'help_menu_opened',
          input: 'pointer'
        })
        menus.contactSupport.reset()
        menus.setHelp(event.currentTarget)
      }}
      avatar={<PersonAvatar name={name} mxcUrl={mxcUrl} size={32} inButton />}
      isAccountOpen={menus.account !== null}
      onAccount={event => {
        app.tracking.trackUiAction({
          name: 'app_frame_used',
          target: 'account',
          input: 'pointer'
        })
        menus.setAccount(event.currentTarget)
      }}
    />
  )
}

function LocalMenus({ menus }: { menus: LocalBarMenus }): ReactElement {
  const { name } = useOwnProfile()
  return (
    <>
      <HelpMenu
        anchor={menus.help}
        onClose={() => {
          menus.setHelp(null)
        }}
        contactSupport={menus.contactSupport}
      />
      <AccountMenu
        anchor={menus.account}
        name={name}
        onClose={() => {
          menus.setAccount(null)
        }}
      />
    </>
  )
}

export function RoomShell(props: ChatShellProps): ReactElement {
  const isInCall = useCallRoomId() !== null
  return (
    <>
      <MiniPlayer />
      <ChatShell
        {...props}
        banner={
          <>
            <OfflineBanner />
            {isInCall ? <FloatingCall /> : <CallPlacementNote />}
            {isInCall && <PipCall />}
            {props.banner}
          </>
        }
      />
    </>
  )
}

function CallPlacementNote(): null {
  useNotePlacement()
  return null
}

export function FramedShell(
  props: Omit<ChatShellProps, 'appBar' | 'bottomBar'>
): ReactElement {
  const { t } = useI18n()
  const { platform = null } = useChatApp()
  const { signOut } = useSession()
  const menus = useLocalBarMenus()
  return (
    <>
      <QuickSwitcher />
      <PersonalizeDialog />
      <RoomShell
        {...props}
        labels={{
          ...props.labels,
          bottomBar: t('frame.rail'),
          skip: t('frame.skip')
        }}
        appBar={
          platform ? (
            <PlatformBar platform={platform} onLogOut={() => void signOut()} />
          ) : (
            <LocalAppBar menus={menus} />
          )
        }
        bottomBar={<FrameBottomNav />}
      />
      {platform ? null : <LocalMenus menus={menus} />}
    </>
  )
}
