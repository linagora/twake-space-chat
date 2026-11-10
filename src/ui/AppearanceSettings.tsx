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
import { useDense } from '@/ds/Density/Density'
import { OptionCards } from '@/ds/OptionCards/OptionCards'
import { ProfileChoices } from '@/ds/ProfileCard/ProfileCard'
import {
  SettingHelper,
  SettingsSection
} from '@/ds/SettingsSection/SettingsSection'
import { Stack } from '@/ds/Stack/Stack'

import { AutoTranslateSetting } from './AutoTranslateSetting'
import { PersonalizePreview } from './PersonalizePreview'
import { useChatApp } from './chatAppContext'
import {
  saveDisplayPreferences,
  saveStatusPreset,
  useDisplayPreferences,
  useHighContrast,
  type BubbleAlign,
  type ClockFormat,
  type DisplayPreferences,
  type TextSize,
  SEEN_STYLES,
  WALLPAPERS
} from './displayPreferences'
import { chatKeys } from './queries'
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
  setting: 'grayscale' | 'do_not_disturb' | 'high_contrast'
  preference: 'grayscale' | 'doNotDisturb' | 'highContrast'
  label: string
}): ReactElement {
  const { app } = useChatApp()
  const display = useDisplayPreferences()
  const size = useDense() ? 'small' : 'medium'
  const highContrast = useHighContrast()
  const checked =
    preference === 'highContrast' ? highContrast : display[preference]
  return (
    <FormControlLabel
      control={
        <Switch
          size={size}
          checked={checked}
          slotProps={{
            input: { 'data-testid': `toggle-${setting}` } as object
          }}
          onChange={(_event, checked) => {
            const change: Partial<DisplayPreferences> = {
              [preference]: checked
            }
            saveDisplayPreferences(change)
            if (preference === 'doNotDisturb') {
              // The status follows: Do not disturb, or back to available
              const preset = checked
                ? 'dnd'
                : display.statusPreset === 'dnd'
                  ? 'available'
                  : display.statusPreset
              saveStatusPreset(preset)
              void app.profile.setPreset?.(preset, 'pointer')
            }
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
      data-testid="common-settings-link"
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

export function AppearanceSettings(): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const isAutoplay = useAutoplay()
  const saveAutoplay = useMutation({
    mutationFn: (value: boolean) =>
      app.notifications.saveAutoplay(value, 'pointer'),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: chatKeys.autoplay(accountKey) })
  })
  const themeMode = useThemeMode()
  const sharedLanguage = useSharedLanguage()
  const display = useDisplayPreferences()
  const size = useDense() ? 'small' : 'medium'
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
          label={t('personalize.theme')}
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
        {/* As wide as its choice, not the whole pane; its icon in blue at
            the right, out of the field (D505) */}
        <Stack align="start">
          <Stack direction="row" gap={1} align="center">
            <TextField
              select
              size={size}
              value={display.language}
              disabled={Boolean(sharedLanguage)}
              slotProps={{
                htmlInput: { 'data-testid': 'language' },
                // The section title is the label: no second one in the field
                select: {
                  SelectDisplayProps: {
                    'aria-label': t('display.language'),
                    // The field the user presses; `language` is its hidden input
                    'data-testid': 'language-select'
                  } as object,
                  // The name alone: the icon of the menu item stays out
                  renderValue: value =>
                    value === 'auto'
                      ? t('display.languageAuto')
                      : LANGUAGE_NAMES[
                          SUPPORTED_LANGUAGES.find(lang => lang === value) ??
                            'en'
                        ]
                }
              }}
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
              <MenuItem value="auto" data-testid="language-auto">
                <ListItemIcon>
                  <Icon icon={Laptop} />
                </ListItemIcon>
                {t('display.languageAuto')}
              </MenuItem>
              {SUPPORTED_LANGUAGES.map(lang => (
                <MenuItem
                  key={lang}
                  value={lang}
                  lang={lang}
                  data-testid="language-option"
                >
                  <ListItemIcon>
                    <Icon icon={Globe} />
                  </ListItemIcon>
                  {LANGUAGE_NAMES[lang]}
                </MenuItem>
              ))}
            </TextField>
            <Icon
              icon={display.language === 'auto' ? Laptop : Globe}
              color="primary"
            />
          </Stack>
        </Stack>
      </SettingsSection>
      <AutoTranslateSetting />
      <SettingsSection title={t('display.density')}>
        {/* The room list as each choice draws it, side by side */}
        <OptionCards
          label={t('display.density')}
          value={display.density}
          choices={(['comfortable', 'compact'] as const).map(choice => ({
            value: choice,
            label: t(`personalize.${choice}`),
            testId: `density-${choice}`,
            preview: (
              <PersonalizePreview
                density={choice}
                roomOrder={display.roomOrder}
              />
            )
          }))}
          onChange={value => {
            const density = value === 'compact' ? 'compact' : 'comfortable'
            saveDisplayPreferences({ density })
            app.tracking.trackUiAction({
              name: 'display_setting_changed',
              setting: 'density',
              value: density,
              input: 'pointer'
            })
          }}
        />
        {/* Animated images: the first frame only, until opened */}
        <FormControlLabel
          control={
            <Switch
              size={size}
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
      {/* The room list: by kind under titles, or by last activity */}
      <SettingsSection title={t('personalize.order')}>
        <OptionCards
          label={t('personalize.order')}
          value={display.roomOrder}
          choices={(['recent', 'sections'] as const).map(choice => ({
            value: choice,
            label: t(`personalize.${choice}`),
            testId: `order-${choice}`,
            preview: (
              <PersonalizePreview
                density={display.density}
                roomOrder={choice}
              />
            )
          }))}
          onChange={value => {
            const roomOrder = value === 'sections' ? 'sections' : 'recent'
            saveDisplayPreferences({ roomOrder })
            app.tracking.trackUiAction({
              name: 'display_setting_changed',
              setting: 'room_order',
              value: roomOrder,
              input: 'pointer'
            })
          }}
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
      <SettingsSection title={t('display.seenStyle')}>
        <ProfileChoices
          label={t('display.seenStyle')}
          value={display.seenStyle}
          choices={SEEN_STYLES.map(choice => ({
            value: choice,
            label: t(`display.seenStyleChoice.${choice}`),
            testId: `seen-style-${choice}`
          }))}
          onChange={value => {
            const seenStyle = SEEN_STYLES.find(choice => choice === value)
            if (!seenStyle) return
            saveDisplayPreferences({ seenStyle })
            app.tracking.trackUiAction({
              name: 'display_setting_changed',
              setting: 'seen_style',
              value: seenStyle,
              input: 'pointer'
            })
          }}
        />
      </SettingsSection>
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
          setting="high_contrast"
          preference="highContrast"
          label={t('display.highContrast')}
        />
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
