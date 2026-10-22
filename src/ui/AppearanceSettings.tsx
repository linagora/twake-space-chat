import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { Globe, Icon, Laptop } from '@linagora/twake-icons'
import {
  FormControlLabel,
  Link,
  ListItemIcon,
  MenuItem,
  Switch,
  TextField
} from '@linagora/twake-mui'

import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '@/app/languages'
import { ProfileChoices } from '@/ds/ProfileCard/ProfileCard'
import {
  SettingHelper,
  SettingsSection
} from '@/ds/SettingsSection/SettingsSection'
import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from './chatAppContext'
import {
  saveDisplayPreferences,
  useDisplayPreferences,
  type BubbleAlign,
  type ClockFormat,
  type DisplayPreferences,
  type TextSize,
  WALLPAPERS
} from './displayPreferences'
import { useSharedLanguage } from './sharedLanguage'
import { useAutoplay } from './useAutoplay'
import { useI18n } from './useI18n'
import { useThemeMode, type ThemeMode } from './useThemeMode'

const THEME_MODES: readonly ThemeMode[] = ['system', 'light', 'dark']

const TEXT_SIZES: readonly TextSize[] = ['small', 'normal', 'large']

const ALIGNS: readonly BubbleAlign[] = ['own-right', 'left']

const CLOCKS: readonly ClockFormat[] = ['auto', '24h', '12h']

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

/** A yes or no choice of this device, tracked as the others. */
function PreferenceSwitch({
  setting,
  preference,
  label
}: {
  setting: 'grayscale' | 'do_not_disturb'
  preference: 'grayscale' | 'doNotDisturb'
  label: string
}): ReactElement {
  const { app } = useChatApp()
  const display = useDisplayPreferences()
  return (
    <FormControlLabel
      control={
        <Switch
          checked={display[preference]}
          slotProps={{
            input: { 'data-testid': `toggle-${setting}` } as object
          }}
          onChange={(_event, checked) => {
            const change: Partial<DisplayPreferences> = {
              [preference]: checked
            }
            saveDisplayPreferences(change)
            app.tracking.trackUiAction({
              name: 'display_setting_changed',
              setting,
              value: String(checked),
              input: 'pointer'
            })
          }}
        />
      }
      label={label}
    />
  )
}

/** The link to the page of the common settings, where shared choices change. */
function CommonSettingsLink(): ReactElement | null {
  const { t } = useI18n()
  const { app } = useChatApp()
  if (!app.settings.commonSettingsUrl) return null
  return (
    <Link
      href={app.settings.commonSettingsUrl}
      underline="always"
      target="_blank"
      rel="noreferrer noopener"
      onClick={() => {
        app.tracking.trackUiAction({
          name: 'common_settings_opened',
          input: 'pointer'
        })
      }}
    >
      {t('theme.openSharedSettings')}
    </Link>
  )
}

export function AppearanceSettings({ label }: { label: string }): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const isAutoplay = useAutoplay()
  const saveAutoplay = useMutation({
    mutationFn: (value: boolean) =>
      app.notifications.saveAutoplay(value, 'pointer'),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ['autoplay', accountKey] })
  })
  const themeMode = useThemeMode()
  const sharedLanguage = useSharedLanguage()
  const display = useDisplayPreferences()
  return (
    <>
      <SettingsSection title={t('personalize.theme')}>
        {/* The theme of the common settings wins (D38): changed there only */}
        {themeMode.shared && (
          <SettingHelper data-testid="theme-shared">
            {t('theme.shared')} <CommonSettingsLink />
          </SettingHelper>
        )}
        <ProfileChoices
          label={label}
          value={themeMode.mode}
          disabled={themeMode.shared}
          choices={THEME_MODES.map(choice => ({
            value: choice,
            label: t(`theme.choice.${choice}`),
            testId: `theme-${choice}`
          }))}
          onChange={value => {
            const mode = THEME_MODES.find(choice => choice === value)
            if (!mode) return
            app.tracking.trackUiAction({
              name: 'theme_changed',
              mode,
              input: 'pointer'
            })
            themeMode.setMode(mode)
          }}
        />
      </SettingsSection>
      <SettingsSection title={t('display.language')}>
        {/* The language of the common settings wins (D67): changed there only */}
        {sharedLanguage && (
          <SettingHelper data-testid="language-shared">
            {t('display.languageShared')} <CommonSettingsLink />
          </SettingHelper>
        )}
        {/* As wide as its choice, not the whole pane */}
        <Stack align="start">
          <TextField
            select
            label={t('display.language')}
            value={display.language}
            disabled={Boolean(sharedLanguage)}
            slotProps={{ htmlInput: { 'data-testid': 'language' } }}
            onChange={event => {
              const value = event.target.value
              const language =
                SUPPORTED_LANGUAGES.find(lang => lang === value) ?? 'auto'
              saveDisplayPreferences({ language })
              app.tracking.trackUiAction({
                name: 'display_setting_changed',
                setting: 'language',
                value: language,
                input: 'pointer'
              })
            }}
          >
            <MenuItem value="auto">
              <ListItemIcon>
                <Icon icon={Laptop} />
              </ListItemIcon>
              {t('display.languageAuto')}
            </MenuItem>
            {SUPPORTED_LANGUAGES.map(lang => (
              <MenuItem key={lang} value={lang} lang={lang}>
                <ListItemIcon>
                  <Icon icon={Globe} />
                </ListItemIcon>
                {LANGUAGE_NAMES[lang]}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
      </SettingsSection>
      <SettingsSection title={t('display.density')}>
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
                app.tracking.trackUiAction({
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
        {/* The room list: by kind under titles, not by last activity */}
        <FormControlLabel
          control={
            <Switch
              checked={display.roomOrder === 'sections'}
              slotProps={{
                input: { 'data-testid': 'toggle-sections' } as object
              }}
              onChange={(_event, checked) => {
                const roomOrder = checked ? 'sections' : 'recent'
                saveDisplayPreferences({ roomOrder })
                app.tracking.trackUiAction({
                  name: 'display_setting_changed',
                  setting: 'room_order',
                  value: roomOrder,
                  input: 'pointer'
                })
              }}
            />
          }
          label={t('rooms.orderChoice.sections')}
        />
        {/* Animated images: the first frame only, until opened */}
        <FormControlLabel
          control={
            <Switch
              checked={isAutoplay}
              disabled={saveAutoplay.isPending}
              slotProps={{
                input: { 'data-testid': 'toggle-autoplay' } as object
              }}
              onChange={(_event, checked) => {
                saveAutoplay.mutate(checked)
              }}
            />
          }
          label={t('display.autoplay')}
        />
      </SettingsSection>
      {/* Chosen with the theme: not while the common settings decide (D261) */}
      {!themeMode.shared && (
        <SettingsSection title={t('display.wallpaper')}>
          <ProfileChoices
            label={t('display.wallpaper')}
            value={display.wallpaper}
            choices={WALLPAPERS.map(choice => ({
              value: choice,
              label: t(`display.wallpaperChoice.${choice}`),
              testId: `wallpaper-${choice}`
            }))}
            onChange={value => {
              const wallpaper = WALLPAPERS.find(choice => choice === value)
              if (!wallpaper) return
              saveDisplayPreferences({ wallpaper })
              app.tracking.trackUiAction({
                name: 'display_setting_changed',
                setting: 'wallpaper',
                value: wallpaper,
                input: 'pointer'
              })
            }}
          />
        </SettingsSection>
      )}
      <SettingsSection title={t('display.textSize')}>
        <ProfileChoices
          label={t('display.textSize')}
          value={display.textSize}
          choices={TEXT_SIZES.map(size => ({
            value: size,
            label: t(`display.textSizeChoice.${size}`),
            testId: `text-size-${size}`
          }))}
          onChange={value => {
            const textSize = TEXT_SIZES.find(choice => choice === value)
            if (!textSize) return
            saveDisplayPreferences({ textSize })
            app.tracking.trackUiAction({
              name: 'display_setting_changed',
              setting: 'text_size',
              value: textSize,
              input: 'pointer'
            })
          }}
        />
      </SettingsSection>
      <SettingsSection title={t('display.accessibility')}>
        <PreferenceSwitch
          setting="grayscale"
          preference="grayscale"
          label={t('display.grayscale')}
        />
      </SettingsSection>
      <SettingsSection title={t('notifications.title')}>
        {/* This device only: the calls still show in their room */}
        <PreferenceSwitch
          setting="do_not_disturb"
          preference="doNotDisturb"
          label={t('notifications.doNotDisturb')}
        />
      </SettingsSection>
      <SettingsSection title={t('display.align')}>
        <ProfileChoices
          label={t('display.align')}
          value={display.bubbleAlign}
          choices={ALIGNS.map(align => ({
            value: align,
            label: t(
              align === 'left'
                ? 'display.alignChoice.left'
                : 'display.alignChoice.ownRight'
            ),
            testId: `align-${align}`
          }))}
          onChange={value => {
            const bubbleAlign = ALIGNS.find(choice => choice === value)
            if (!bubbleAlign) return
            saveDisplayPreferences({ bubbleAlign })
            app.tracking.trackUiAction({
              name: 'display_setting_changed',
              setting: 'bubble_align',
              value: bubbleAlign,
              input: 'pointer'
            })
          }}
        />
      </SettingsSection>
      <SettingsSection title={t('display.clock')}>
        <ProfileChoices
          label={t('display.clock')}
          value={display.clock}
          choices={CLOCKS.map(clock => ({
            value: clock,
            label: t(`display.clockChoice.${clock}`),
            testId: `clock-${clock}`
          }))}
          onChange={value => {
            const clock = CLOCKS.find(choice => choice === value)
            if (!clock) return
            saveDisplayPreferences({ clock })
            app.tracking.trackUiAction({
              name: 'display_setting_changed',
              setting: 'clock',
              value: clock,
              input: 'pointer'
            })
          }}
        />
      </SettingsSection>
    </>
  )
}
