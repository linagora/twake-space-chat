import { useMutation, useQuery } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useMatch, useNavigate, useSearchParams } from 'react-router'

import { SdkProvider, TwakeBar } from '@linagora/twake-bar'
import { Account, Comment, Icon, Logout, Profile } from '@linagora/twake-icons'
import {
  Dialog,
  DialogContent,
  Divider,
  ListItemIcon,
  Menu,
  MenuItem,
  Typography
} from '@linagora/twake-mui'
import { type Sdk } from '@linagora/twake-sdk'

import { APP_VERSION } from '@/app/config'
import { useSession } from '@/app/session'
import { isTeamsTab } from '@/app/teamsTab'
import { safeDecode } from '@/domain/safeDecode'
import { AppBar } from '@/ds/AppBar/AppBar'
import { BottomNav } from '@/ds/BottomNav/BottomNav'
import { ChatShell, type ChatShellProps } from '@/ds/ChatShell/ChatShell'
import { Stack } from '@/ds/Stack/Stack'
import { MiniPlayer } from '@/ds/VideoPreview/MiniPlayer'

import { AccountMenuItems, SignOutAllItem } from './AccountsSettings'
import { ClosableDialogTitle } from './ClosableDialogTitle'
import { FeedbackButton } from './FeedbackButton'
import { OfflineBanner } from './OfflineBanner'
import { PersonAvatar } from './PersonAvatar'
import { PersonalizeDialog } from './PersonalizeDialog'
import { QuickSwitcher } from './QuickSwitcher'
import { ShortcutsDialog } from './ShortcutsDialog'
import { useAccountsUnread } from './accounts'
import { useCallRoomId } from './calls/useCall'
import { useNotePlacement } from './calls/useNotePlacement'
import { useChatApp } from './chatAppContext'
import {
  AddAccountDialog,
  FloatingCall,
  PipCall,
  StatusDialog
} from './lazyPanels'
import { ownProfileQuery } from './queries'
import { useI18n } from './useI18n'
import { usePerson } from './usePerson'
import { useSections } from './useSections'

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

function FrameBottomNav(): ReactElement {
  return <BottomNav items={useSections()} />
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
  // Teams has its own header and its own navigation around the tab
  const isFramedByTeams = isTeamsTab()
  const appBar = platform ? (
    <PlatformBar platform={platform} onLogOut={() => void signOut()} />
  ) : (
    <LocalAppBar menus={menus} />
  )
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
        appBar={isFramedByTeams ? undefined : appBar}
        bottomBar={isFramedByTeams ? undefined : <FrameBottomNav />}
      />
      {platform || isFramedByTeams ? null : <LocalMenus menus={menus} />}
    </>
  )
}
