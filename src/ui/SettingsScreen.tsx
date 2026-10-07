import { type ReactElement, type ReactNode } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'

import {
  Account,
  Bell,
  Icon,
  InfoOutlined,
  Lock,
  Logout,
  Palette,
  Stats
} from '@linagora/twake-icons'
import {
  FormControlLabel,
  Link,
  MenuItem,
  Radio,
  RadioGroup,
  Switch,
  TextField,
  Typography,
  useMediaQuery,
  useTheme
} from '@linagora/twake-mui'

import { APP_VERSION } from '@/app/config'
import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '@/app/languages'
import { useSession } from '@/app/session'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { SettingsList } from '@/ds/SettingsList/SettingsList'
import { Stack } from '@/ds/Stack/Stack'

import { consentTexts, useAnalyticsConsent } from './AnalyticsConsentBar'
import { FramedShell, useOwnProfile } from './AppFrame'
import { BackToList } from './BackToList'
import { DeviceVerificationDialog } from './DeviceVerificationDialog'
import { NotificationSettings } from './NotificationSettings'
import { PersonAvatar } from './PersonAvatar'
import { ProfileSettings } from './ProfileSettings'
import { SecurityBanner } from './SecurityBanner'
import { SecuritySettings } from './SecuritySettings'
import { useChatApp } from './chatAppContext'
import {
  saveDisplayPreferences,
  useDisplayPreferences,
  type ClockFormat,
  type RoomOrder
} from './displayPreferences'
import { useI18n } from './useI18n'
import { useThemeMode, type ThemeMode } from './useThemeMode'

type SectionId =
  | 'account'
  | 'notifications'
  | 'appearance'
  | 'analytics'
  | 'security'
  | 'about'

const THEME_MODES: readonly ThemeMode[] = ['system', 'light', 'dark']

const CLOCKS: readonly ClockFormat[] = ['auto', '24h', '12h']

const ORDERS: readonly RoomOrder[] = ['category', 'recent']

// Each language in its own name, as language pickers show them
const LANGUAGE_NAMES: Record<SupportedLanguage, string> = {
  en: 'English',
  fr: 'Français',
  de: 'Deutsch',
  es: 'Español',
  it: 'Italiano',
  ru: 'Русский',
  vi: 'Tiếng Việt'
}

function AppearanceSettings({ label }: { label: string }): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const themeMode = useThemeMode()
  const display = useDisplayPreferences()
  return (
    <>
      {/* The theme of the common settings wins (D38): changed there only */}
      {themeMode.shared && (
        <Typography variant="body2" data-testid="theme-shared">
          {t('theme.shared')}{' '}
          {app.commonSettingsUrl && (
            <Link
              href={app.commonSettingsUrl}
              target="_blank"
              rel="noreferrer noopener"
              onClick={() => {
                app.trackUiAction({
                  name: 'common_settings_opened',
                  input: 'pointer'
                })
              }}
            >
              {t('theme.openSharedSettings')}
            </Link>
          )}
        </Typography>
      )}
      <RadioGroup
        aria-label={label}
        value={themeMode.mode}
        onChange={(_event, value) => {
          const mode = THEME_MODES.find(choice => choice === value)
          if (!mode) return
          app.trackUiAction({ name: 'theme_changed', mode, input: 'pointer' })
          themeMode.setMode(mode)
        }}
      >
        {THEME_MODES.map(choice => (
          <FormControlLabel
            key={choice}
            value={choice}
            disabled={themeMode.shared}
            control={
              <Radio
                slotProps={{
                  input: { 'data-testid': `theme-${choice}` } as object
                }}
              />
            }
            label={t(`theme.choice.${choice}`)}
          />
        ))}
      </RadioGroup>
      <TextField
        select
        label={t('display.language')}
        value={display.language}
        slotProps={{ htmlInput: { 'data-testid': 'language' } }}
        onChange={event => {
          const value = event.target.value
          const language =
            SUPPORTED_LANGUAGES.find(lang => lang === value) ?? 'auto'
          saveDisplayPreferences({ language })
          app.trackUiAction({
            name: 'display_setting_changed',
            setting: 'language',
            value: language,
            input: 'pointer'
          })
        }}
      >
        <MenuItem value="auto">{t('display.languageAuto')}</MenuItem>
        {SUPPORTED_LANGUAGES.map(lang => (
          <MenuItem key={lang} value={lang} lang={lang}>
            {LANGUAGE_NAMES[lang]}
          </MenuItem>
        ))}
      </TextField>
      <Typography variant="subtitle2" component="h2">
        {t('display.density')}
      </Typography>
      {/* The reduced view of the room list: small avatars, no last message */}
      <FormControlLabel
        control={
          <Switch
            checked={display.density === 'compact'}
            slotProps={{
              input: { 'data-testid': 'toggle-compact' } as object
            }}
            onChange={(_event, checked) => {
              const density = checked ? 'compact' : 'comfortable'
              saveDisplayPreferences({ density })
              app.trackUiAction({
                name: 'display_setting_changed',
                setting: 'density',
                value: density,
                input: 'pointer'
              })
            }}
          />
        }
        label={t('display.densityChoice.compact')}
      />
      {/* The room list: every room by its last activity, not by kind */}
      <FormControlLabel
        control={
          <Switch
            checked={display.roomOrder === 'recent'}
            slotProps={{
              input: { 'data-testid': 'toggle-recent' } as object
            }}
            onChange={(_event, checked) => {
              const roomOrder = checked ? 'recent' : 'category'
              saveDisplayPreferences({ roomOrder })
              app.trackUiAction({
                name: 'display_setting_changed',
                setting: 'room_order',
                value: roomOrder,
                input: 'pointer'
              })
            }}
          />
        }
        label={t('rooms.orderChoice.recent')}
      />
      <Typography variant="subtitle2" component="h2">
        {t('rooms.order')}
      </Typography>
      <RadioGroup
        aria-label={t('rooms.order')}
        value={display.roomOrder}
        onChange={(_event, value) => {
          const roomOrder = ORDERS.find(choice => choice === value)
          if (!roomOrder) return
          saveDisplayPreferences({ roomOrder })
          app.trackUiAction({
            name: 'display_setting_changed',
            setting: 'room_order',
            value: roomOrder,
            input: 'pointer'
          })
        }}
      >
        {ORDERS.map(order => (
          <FormControlLabel
            key={order}
            value={order}
            control={
              <Radio
                slotProps={{
                  input: { 'data-testid': `room-order-${order}` } as object
                }}
              />
            }
            label={t(`rooms.orderChoice.${order}`)}
          />
        ))}
      </RadioGroup>
      <Typography variant="subtitle2" component="h2">
        {t('display.clock')}
      </Typography>
      <RadioGroup
        aria-label={t('display.clock')}
        value={display.clock}
        onChange={(_event, value) => {
          const clock = CLOCKS.find(choice => choice === value)
          if (!clock) return
          saveDisplayPreferences({ clock })
          app.trackUiAction({
            name: 'display_setting_changed',
            setting: 'clock',
            value: clock,
            input: 'pointer'
          })
        }}
      >
        {CLOCKS.map(clock => (
          <FormControlLabel
            key={clock}
            value={clock}
            control={
              <Radio
                slotProps={{
                  input: { 'data-testid': `clock-${clock}` } as object
                }}
              />
            }
            label={t(`display.clockChoice.${clock}`)}
          />
        ))}
      </RadioGroup>
    </>
  )
}

/**
 * The settings of the account, a screen of their own (DECISION.md D32): the
 * sections on the left, the one chosen in the main area. On a phone, the
 * list first, then the section with a way back.
 */
export function SettingsScreen(): ReactElement {
  const { t } = useI18n()
  const { app, userId, supportUrl } = useChatApp()
  const { signOut } = useSession()
  const navigate = useNavigate()
  const { section: param } = useParams()
  const isNarrow = useMediaQuery(useTheme().breakpoints.down('md'))
  const analyticsConsent = useAnalyticsConsent()
  const profile = useOwnProfile()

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
      content: <AppearanceSettings label={t('settings.appearance')} />
    },
    // Without an analytics endpoint nor Sentry, nothing to consent to
    ...(analyticsConsent
      ? [
          {
            id: 'analytics' as const,
            label: t(consentTexts(analyticsConsent.scope).setting),
            icon: <Icon icon={Stats} />,
            content: (
              <FormControlLabel
                control={
                  <Switch
                    checked={analyticsConsent.choice === true}
                    slotProps={{
                      input: { 'data-testid': 'toggle-analytics' } as object
                    }}
                    onChange={(_event, checked) => {
                      analyticsConsent.choose(checked)
                    }}
                  />
                }
                label={t(consentTexts(analyticsConsent.scope).setting)}
              />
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
          <Typography data-testid="app-version">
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
                  app.trackUiAction({ name: 'help_opened', input: 'pointer' })
                }}
              >
                {t('settings.help')}
              </Link>
            </Typography>
          ) : null}
        </>
      )
    }
  ]
  // A wide screen shows the first section until one is chosen
  const shown =
    param === undefined
      ? isNarrow
        ? undefined
        : sections[0]
      : sections.find(section => section.id === param)
  if (param !== undefined && !shown) return <Navigate to="/settings" replace />

  return (
    <FramedShell
      labels={{
        start: t('rooms.settings'),
        main: shown?.label ?? t('rooms.settings'),
        end: t('regions.details')
      }}
      narrowPane={param === undefined ? 'start' : 'main'}
      banner={
        <>
          <SecurityBanner />
          {/* The verification of a device, asked from its section, shows here */}
          <DeviceVerificationDialog />
        </>
      }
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
          sections={sections.map(({ id, label, icon }) => ({
            id,
            label,
            icon,
            'data-testid': `open-${id}`
          }))}
          selectedId={shown?.id ?? null}
          onSelect={id => {
            const section = sections.find(found => found.id === id)
            if (!section) return
            app.trackUiAction({
              name: 'settings_opened',
              what: section.id,
              input: 'pointer'
            })
            void navigate(`/settings/${id}`)
          }}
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
            <Stack grow scroll padding={2} gap={2}>
              {shown.content}
            </Stack>
          </Stack>
        ) : null
      }
    />
  )
}
