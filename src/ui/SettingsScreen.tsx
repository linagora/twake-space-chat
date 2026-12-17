import { useMutation } from '@tanstack/react-query'
import { type ReactElement, type ReactNode } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'

import {
  Account,
  Accounts,
  Archive,
  Bell,
  BugReport,
  FolderOutlined,
  Icon,
  InfoOutlined,
  Key,
  Lock,
  Logout,
  Palette,
  Stats
} from '@linagora/twake-icons'
import {
  FormControlLabel,
  Link,
  Switch,
  Typography,
  useMediaQuery,
  useTheme
} from '@linagora/twake-mui'

import { APP_VERSION } from '@/app/config'
import {} from '@/app/languages'
import { useSession } from '@/app/session'
import { MAX_ACCOUNTS } from '@/app/sessionAccounts'
import { AssistantIcon } from '@/ds/AssistantIcon/AssistantIcon'
import { useDense } from '@/ds/Density/Density'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { SettingsList } from '@/ds/SettingsList/SettingsList'
import {
  SettingHelper,
  useSettingsGap
} from '@/ds/SettingsSection/SettingsSection'
import { Stack } from '@/ds/Stack/Stack'
import { Keyboard } from '@/ds/icons'

import { AccountsSettings } from './AccountsSettings'
import { useAnalyticsConsent } from './AnalyticsConsentBar'
import { FramedShell, useOwnProfile } from './AppFrame'
import { AppearanceSettings } from './AppearanceSettings'
import { ArchiveSettings } from './ArchiveSettings'
import {
  AssistantSuggestionsSetting,
  useAssistantSuggestions
} from './AssistantSuggestionsSetting'
import { BackToList } from './BackToList'
import { BotsSetting } from './BotsSetting'
import { DevelopmentSettings } from './DevelopmentSettings'
import { FolderSettings } from './FolderSettings'
import {
  MyAssistantSetting,
  useHasMyAssistantAction
} from './MyAssistantSetting'
import { NotificationSettings } from './NotificationSettings'
import { PersonAvatar } from './PersonAvatar'
import { ProfileSettings } from './ProfileSettings'
import { QuestionPopupsSetting } from './QuestionPopupsSetting'
import { SecurityBanner } from './SecurityBanner'
import { SecuritySettings } from './SecuritySettings'
import { ShortcutsSettings } from './ShortcutsSettings'
import { useChatApp } from './chatAppContext'
import { useDevReveal } from './devFlags'
import {} from './displayPreferences'
import {} from './sharedLanguage'
import { useHasBots } from './useBots'
import { useI18n } from './useI18n'
import { useSuperviseBot } from './useSuperviseBot'
import {} from './useThemeMode'

type SectionId =
  | 'account'
  | 'accounts'
  | 'notifications'
  | 'appearance'
  | 'shortcuts'
  | 'archive'
  | 'folders'
  | 'assistant'
  | 'bots'
  | 'analytics'
  | 'security'
  | 'about'
  | 'development'

/**
 * The settings of the account, a screen of their own (DECISION.md D32): the
 * sections on the left, the one chosen in the main area. On a phone, the
 * list first, then the section with a way back.
 */
export function SettingsScreen(): ReactElement {
  const { t } = useI18n()
  const size = useDense() ? 'small' : 'medium'
  // The same space above the line of a section as under it
  const gap = useSettingsGap()
  const { app, userId, supportUrl, homeserverUrl } = useChatApp()
  const session = useSession()
  const { signOut } = session
  const navigate = useNavigate()
  const { section: param } = useParams()
  const isNarrow = useMediaQuery(useTheme().breakpoints.down('md'))
  const analyticsConsent = useAnalyticsConsent()
  const suggestions = useAssistantSuggestions()
  const hasAssistantAction = useHasMyAssistantAction()
  const hasBots = useHasBots()
  const superviseBot = useSuperviseBot()
  const profile = useOwnProfile()
  // 10 clicks on « About » reveal the Development section (per device)
  const dev = useDevReveal()
  // The direct room with the support contact of the well-known (D12)
  const contactSupport = useMutation({
    mutationFn: async () => {
      const result = await app.settings.openSupport?.('pointer')
      if (!result?.ok) throw new Error(result?.error ?? 'no_support')
      return result.roomId
    },
    onSuccess: roomId => {
      void navigate(`/rooms/${encodeURIComponent(roomId)}`)
    }
  })

  const sections: {
    id: SectionId
    label: string
    icon: ReactNode
    content: ReactNode
  }[] = [
    {
      id: 'account',
      label: t('profileSettings.title'),
      icon: <Icon icon={Account} />,
      content: <ProfileSettings />
    },
    // Every Matrix account of the browser (D373)
    {
      id: 'accounts',
      label: t('accounts.title'),
      icon: <Icon icon={Accounts} />,
      content: <AccountsSettings />
    },
    {
      id: 'notifications',
      label: t('notifications.title'),
      icon: <Icon icon={Bell} />,
      content: <NotificationSettings />
    },
    {
      id: 'appearance',
      label: t('settings.appearance'),
      icon: <Icon icon={Palette} />,
      content: <AppearanceSettings />
    },
    {
      id: 'shortcuts',
      label: t('shortcuts.title'),
      icon: <Icon icon={Keyboard} />,
      content: <ShortcutsSettings />
    },
    {
      id: 'folders',
      label: t('folders.title'),
      icon: <Icon icon={FolderOutlined} />,
      content: <FolderSettings />
    },
    {
      id: 'archive',
      label: t('archive.title'),
      icon: <Icon icon={Archive} />,
      content: <ArchiveSettings />
    },
    // Only where ToM answers for the harness (D139)
    ...(suggestions === null && !hasAssistantAction
      ? []
      : [
          {
            id: 'assistant' as const,
            label: t('assistantSuggestions.title'),
            icon: <AssistantIcon />,
            content: (
              <>
                <MyAssistantSetting />
                <AssistantSuggestionsSetting />
                <QuestionPopupsSetting />
              </>
            )
          }
        ]),
    // Only where the side service answers for the bot accounts (D946)
    ...(hasBots
      ? [
          {
            id: 'bots' as const,
            label: t('bots.title'),
            icon: <Icon icon={Key} />,
            content: (
              <BotsSetting
                homeserverUrl={homeserverUrl ?? ''}
                onForget={session.removeSupervisedAccount}
                onSignIn={session.signInTwakeSso}
                hasFreeAccountSlot={() =>
                  session.state.status !== 'ready' ||
                  session.state.accounts.length < MAX_ACCOUNTS
                }
                onSupervise={supervision =>
                  superviseBot({
                    ...supervision,
                    homeserverUrl: homeserverUrl ?? ''
                  })
                }
              />
            )
          }
        ]
      : []),
    // Without an analytics endpoint, nothing to consent to
    ...(analyticsConsent
      ? [
          {
            id: 'analytics' as const,
            label: t('analytics.setting'),
            icon: <Icon icon={Stats} />,
            content: (
              <Stack gap={1}>
                <FormControlLabel
                  control={
                    <Switch
                      size={size}
                      checked={analyticsConsent.choice === true}
                      slotProps={{
                        input: { 'data-testid': 'toggle-analytics' } as object
                      }}
                      onChange={(_event, checked) => {
                        analyticsConsent.choose(checked)
                      }}
                    />
                  }
                  label={t('analytics.setting')}
                />
                {/* What is sent, the words of the consent bar */}
                <SettingHelper data-testid="analytics-help">
                  {t('analytics.text')}
                </SettingHelper>
              </Stack>
            )
          }
        ]
      : []),
    {
      id: 'security',
      label: t('devices.title'),
      icon: <Icon icon={Lock} />,
      content: <SecuritySettings />
    },
    {
      id: 'about',
      label: t('settings.about'),
      icon: <Icon icon={InfoOutlined} />,
      // For support: which release is running, and where to ask
      content: (
        <>
          <Typography data-testid="app-version" onClick={dev.onVersionClick}>
            {t('rooms.version', { version: APP_VERSION })}
          </Typography>
          {supportUrl ? (
            <Typography>
              <Link
                href={supportUrl}
                target="_blank"
                rel="noreferrer noopener"
                data-testid="help-link"
                onClick={() => {
                  app.tracking.trackUiAction({
                    name: 'help_opened',
                    input: 'pointer'
                  })
                }}
              >
                {t('settings.help')}
              </Link>
            </Typography>
          ) : null}
          {app.settings.openSupport ? (
            <Typography>
              <Link
                component="button"
                type="button"
                data-testid="contact-support"
                onClick={() => {
                  contactSupport.mutate()
                }}
              >
                {t('settings.contactSupport')}
              </Link>
              {contactSupport.isError ? (
                <Typography role="alert" color="error" component="span">
                  {' '}
                  {t('settings.contactSupportFailed')}
                </Typography>
              ) : null}
            </Typography>
          ) : null}
        </>
      )
    },
    ...(dev.revealed
      ? [
          {
            id: 'development' as const,
            label: t('settings.development'),
            icon: <Icon icon={BugReport} />,
            content: <DevelopmentSettings />
          }
        ]
      : [])
  ]
  // A wide screen shows the first section until one is chosen
  const shown =
    param === undefined
      ? isNarrow
        ? undefined
        : sections[0]
      : sections.find(section => section.id === param)
  if (param !== undefined && !shown) return <Navigate to="/settings" replace />
  const open = (id: string): void => {
    const section = sections.find(found => found.id === id)
    if (!section) return
    dev.onSelect(id)
    app.tracking.trackUiAction({
      name: 'settings_opened',
      what: section.id,
      input: 'pointer'
    })
    void navigate(`/settings/${id}`)
  }

  return (
    <FramedShell
      labels={{
        start: t('rooms.settings'),
        main: shown?.label ?? t('rooms.settings'),
        end: t('regions.details')
      }}
      narrowPane={param === undefined ? 'start' : 'main'}
      banner={<SecurityBanner />}
      start={
        <SettingsList
          title={t('rooms.settings')}
          profile={{
            avatar: (
              <PersonAvatar
                name={profile.name}
                mxcUrl={profile.mxcUrl}
                size={56}
              />
            ),
            name: profile.name,
            id: userId
          }}
          // Profile has no row: the block of the user at the top opens it
          sections={sections
            .filter(({ id }) => id !== 'account')
            .map(({ id, label, icon }) => ({
              id,
              label,
              icon,
              'data-testid': `open-${id}`
            }))}
          selectedId={shown?.id ?? null}
          onSelect={open}
          onOpenProfile={() => {
            open('account')
          }}
          isProfileSelected={shown?.id === 'account'}
          signOutLabel={t('rooms.signOut')}
          signOutIcon={<Icon icon={Logout} />}
          onSignOut={() => {
            void signOut()
          }}
        />
      }
      main={
        shown ? (
          <Stack grow data-testid={`settings-${shown.id}`}>
            <PaneHeader
              level={1}
              focusKey={shown.id}
              navigation={
                <BackToList to="/settings" label={t('settings.back')} />
              }
              title={shown.label}
            />
            <Stack grow scroll padding={2}>
              {/* Blocks as wide as the design (610 px), not the whole pane */}
              <Stack gap={gap} maxWidth={610}>
                {shown.content}
              </Stack>
            </Stack>
          </Stack>
        ) : null
      }
    />
  )
}
