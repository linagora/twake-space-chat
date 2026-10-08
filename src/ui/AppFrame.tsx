import { useState, type ReactElement } from 'react'
import { useMatch, useNavigate, useSearchParams } from 'react-router'

import { SdkProvider, TwakeBar } from '@linagora/twake-bar'
import { Discuss, Icon, People, Setting } from '@linagora/twake-icons'
import { Divider, Menu, MenuItem, Typography } from '@linagora/twake-mui'
import { type Sdk } from '@linagora/twake-sdk'

import { useSession } from '@/app/session'
import { AppBar } from '@/ds/AppBar/AppBar'
import { ChatShell, type ChatShellProps } from '@/ds/ChatShell/ChatShell'
import { IconAction } from '@/ds/IconAction/IconAction'
import { NavRail } from '@/ds/NavRail/NavRail'
import { Campaign } from '@/ds/icons'

import { useIsPage } from './BroadcastList'
import { FeedbackButton } from './FeedbackButton'
import { OfflineBanner } from './OfflineBanner'
import { PersonAvatar } from './PersonAvatar'
import { StatusDialog } from './StatusDialog'
import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'
import { usePerson } from './usePerson'

/** The name and the picture of the user, as the frame and the settings show them. */
export function useOwnProfile(): { name: string; mxcUrl: string | null } {
  const { userId } = useChatApp()
  // ToM knows the name and the picture; without it, the initials of the id
  // ponytail: no Matrix profile lookup; add one if accounts without ToM matter
  const person = usePerson(userId)
  return {
    name: person?.displayName ?? userId,
    mxcUrl: person?.avatarUrl ?? null
  }
}

// The icon and the « Chat » text of the logo, as the other Twake apps give theirs
const CHAT_APP = {
  slug: 'chat',
  name: 'Twake Chat',
  icon: '/twake-chat-icon.svg',
  textIcon: '/twake-chat-text.svg'
}

/** The bar of the Twake platform (D64): home, the other apps, the account. */
function PlatformBar({
  platform,
  onLogOut
}: {
  platform: Sdk
  onLogOut: () => void
}): ReactElement {
  return (
    <SdkProvider client={platform}>
      <TwakeBar app={CHAT_APP} onLogOut={onLogOut} />
    </SdkProvider>
  )
}

/**
 * The chat screen in the frame of Twake Chat: the app bar and the rail around
 * the panes, always (DECISION.md D29). The bar is the platform's when the
 * Twake SSO named one (D64), the local one else, where a button without an
 * action of the app is shown disabled: help and the Twake apps.
 */
export function FramedShell(
  props: Omit<ChatShellProps, 'appBar' | 'rail'>
): ReactElement {
  const { t } = useI18n()
  const { app, userId, platform = null } = useChatApp()
  const { signOut } = useSession()
  const navigate = useNavigate()
  const [, setSearchParams] = useSearchParams()
  const match = useMatch('/rooms/:roomId')
  const roomId = match?.params.roomId
    ? decodeURIComponent(match.params.roomId)
    : null
  // The settings are a screen of their own, beside the discussions
  const isSettings = useMatch('/settings/*') !== null
  const isContacts = useMatch('/contacts') !== null
  // The Broadcasts (D90): their list, a new one, or one of them open
  const isBroadcastList = useMatch('/broadcasts') !== null
  const isNewPage = useMatch('/new/page') !== null
  const isPageOpen = useIsPage(roomId)
  const isBroadcasts = isBroadcastList || isNewPage || isPageOpen
  const [accountMenu, setAccountMenu] = useState<HTMLElement | null>(null)
  const [isStatusOpen, setIsStatusOpen] = useState(false)
  const { name, mxcUrl } = useOwnProfile()
  const avatar = (size: number): ReactElement => (
    <PersonAvatar name={name} mxcUrl={mxcUrl} size={size} inButton />
  )
  const openAccount = (anchor: HTMLElement): void => {
    app.tracking.trackUiAction({
      name: 'app_frame_used',
      target: 'account',
      input: 'pointer'
    })
    setAccountMenu(anchor)
  }

  return (
    <>
      <FeedbackButton />
      <ChatShell
        {...props}
        banner={
          <>
            <OfflineBanner />
            {props.banner}
          </>
        }
        labels={{
          ...props.labels,
          rail: t('frame.rail'),
          skip: t('frame.skip')
        }}
        appBar={
          platform ? (
            <PlatformBar platform={platform} onLogOut={() => void signOut()} />
          ) : (
            <AppBar
              labels={{
                help: t('frame.help'),
                apps: t('frame.apps'),
                account: t('frame.account')
              }}
              avatar={avatar(32)}
              isAccountOpen={accountMenu !== null}
              onAccount={event => {
                openAccount(event.currentTarget)
              }}
            />
          )
        }
        rail={
          <NavRail
            items={[
              {
                key: 'contacts',
                icon: <Icon icon={People} />,
                label: t('frame.contacts'),
                isSelected: isContacts,
                'data-testid': 'rail-contacts',
                onClick: () => {
                  app.tracking.trackUiAction({
                    name: 'app_frame_used',
                    target: 'contacts',
                    input: 'pointer'
                  })
                  void navigate('/contacts')
                }
              },
              {
                key: 'discussions',
                icon: <Icon icon={Discuss} />,
                label: t('frame.discussions'),
                isSelected: !isSettings && !isContacts && !isBroadcasts,
                'data-testid': 'rail-discussions',
                onClick: () => {
                  app.tracking.trackUiAction({
                    name: 'app_frame_used',
                    target: 'discussions',
                    input: 'pointer'
                  })
                  void navigate('/')
                }
              },
              {
                key: 'broadcasts',
                icon: <Icon icon={Campaign} />,
                label: t('frame.broadcasts'),
                isSelected: isBroadcasts,
                'data-testid': 'rail-broadcasts',
                onClick: () => {
                  app.tracking.trackUiAction({
                    name: 'app_frame_used',
                    target: 'broadcasts',
                    input: 'pointer'
                  })
                  void navigate('/broadcasts')
                }
              },
              {
                key: 'settings',
                icon: <Icon icon={Setting} />,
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
            footer={
              <IconAction
                label={t('frame.account')}
                aria-haspopup="menu"
                aria-expanded={accountMenu !== null}
                data-testid="rail-account"
                onClick={event => {
                  openAccount(event.currentTarget)
                }}
              >
                {avatar(40)}
              </IconAction>
            }
          />
        }
      />
      <Menu
        anchorEl={accountMenu}
        open={accountMenu !== null}
        onClose={() => {
          setAccountMenu(null)
        }}
      >
        {/* Who is signed in: read in full colour, not faded as a disabled
            item (1.4.3), and still reached by the arrows; it does nothing */}
        <MenuItem aria-disabled data-testid="account-identity">
          <Typography variant="body2" noWrap>
            {t('rooms.account', { name })}
          </Typography>
        </MenuItem>
        <Divider />
        {/* The profile opens in the side pane of a room (?user=) */}
        <MenuItem
          data-testid="open-my-profile"
          disabled={roomId === null}
          onClick={() => {
            setAccountMenu(null)
            if (roomId === null) return
            app.profile.trackProfileOpened(roomId, 'account_menu', 'pointer')
            setSearchParams({ user: userId })
          }}
        >
          {t('frame.myProfile')}
        </MenuItem>
        {app.profile.setStatus ? (
          <MenuItem
            data-testid="set-my-status"
            onClick={() => {
              setAccountMenu(null)
              setIsStatusOpen(true)
            }}
          >
            {t('status.set')}
          </MenuItem>
        ) : null}
        <MenuItem
          data-testid="account-sign-out"
          onClick={() => {
            setAccountMenu(null)
            void signOut()
          }}
        >
          {t('rooms.signOut')}
        </MenuItem>
      </Menu>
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
