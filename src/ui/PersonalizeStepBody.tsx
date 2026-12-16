import { type ReactElement } from 'react'

import {
  DialogContentText,
  FormControlLabel,
  Radio,
  RadioGroup,
  Typography
} from '@linagora/twake-mui'

import { type ComposerStyle } from '@/domain/composerStyle'
import { type PersonalizeStep } from '@/domain/personalizedSteps'
import { OptionCards } from '@/ds/OptionCards/OptionCards'
import { TwoColumns } from '@/ds/TwoColumns/TwoColumns'

import { PersonalizePreview } from './PersonalizePreview'
import {
  BubbleAlignCards,
  ComposerStyleChoices,
  SeenStyleCards
} from './PreferenceCards'
import { useChatApp } from './chatAppContext'
import {
  saveDisplayPreferences,
  useDisplayPreferences
} from './displayPreferences'
import { useI18n } from './useI18n'
import { useThemeMode, type ThemeMode } from './useThemeMode'

const THEME_MODES: readonly ThemeMode[] = ['system', 'light', 'dark']

/** The room list steps: the two cards of the layout (density) or of the order. */
function ListStep({ id }: { id: 'density' | 'order' }): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const display = useDisplayPreferences()
  const choose = (setting: 'density' | 'room_order', value: string): void => {
    app.tracking.trackUiAction({
      name: 'display_setting_changed',
      setting,
      value,
      input: 'pointer'
    })
  }
  if (id === 'density')
    return (
      <OptionCards
        label={t('display.density')}
        value={display.density}
        choices={(['comfortable', 'compact'] as const).map(choice => ({
          value: choice,
          label: t(`personalize.${choice}`),
          testId: `personalize-${choice}`,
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
          choose('density', density)
        }}
      />
    )
  return (
    <OptionCards
      label={t('personalize.order')}
      value={display.roomOrder}
      choices={(['recent', 'sections'] as const).map(choice => ({
        value: choice,
        label: t(`personalize.${choice}`),
        testId: `personalize-${choice}`,
        preview: (
          <PersonalizePreview density={display.density} roomOrder={choice} />
        )
      }))}
      onChange={value => {
        const roomOrder = value === 'sections' ? 'sections' : 'recent'
        saveDisplayPreferences({ roomOrder })
        choose('room_order', roomOrder)
      }}
    />
  )
}

/** The theme step: the three modes beside the room list in that theme. */
function ThemeStep(): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const themeMode = useThemeMode()
  return (
    <TwoColumns>
      {/* The theme of the common settings wins (D38) */}
      <RadioGroup
        aria-label={t('personalize.theme')}
        value={themeMode.mode}
        onChange={(_event, value) => {
          const mode = THEME_MODES.find(choice => choice === value)
          if (!mode) return
          app.tracking.trackUiAction({
            name: 'theme_changed',
            mode,
            input: 'pointer'
          })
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
                  input: {
                    'data-testid': `personalize-theme-${choice}`
                  } as object
                }}
              />
            }
            label={t(`theme.choice.${choice}`)}
          />
        ))}
      </RadioGroup>
      <PersonalizePreview />
    </TwoColumns>
  )
}

/** The style picked on the message field step, held by the dialog until the step is left (Dxxx). */
export interface ComposerChoice {
  value: ComposerStyle
  onChange: (style: ComposerStyle) => void
}

/** What each step asks: its title, its help line and its choices. */
const STEPS: Record<
  PersonalizeStep,
  {
    title: string
    help: string
    body: (composer: ComposerChoice) => ReactElement
  }
> = {
  density: {
    title: 'display.density',
    help: 'personalize.text',
    body: () => <ListStep id="density" />
  },
  order: {
    title: 'personalize.order',
    help: 'personalize.text',
    body: () => <ListStep id="order" />
  },
  theme: {
    title: 'personalize.theme',
    help: 'personalize.text',
    body: () => <ThemeStep />
  },
  'seen-style': {
    title: 'display.seenStyle',
    help: 'personalize.helpSeenStyle',
    body: () => <SeenStyleCards testIdPrefix="personalize-seen" />
  },
  'composer-choice': {
    title: 'display.composerStyle',
    help: 'personalize.helpComposer',
    body: composer => (
      <ComposerStyleChoices
        testIdPrefix="personalize-composer"
        value={composer.value}
        onChange={composer.onChange}
      />
    )
  },
  align: {
    title: 'display.align',
    help: 'personalize.helpAlign',
    body: () => <BubbleAlignCards testIdPrefix="personalize-align" />
  }
}

/**
 * The body of one step of the first-run dialog: its help line, its title and
 * its choices, each saved at once. A step is picked by its id, which the
 * browser and the account remember as seen (`PERSONALIZE_STEPS`).
 *
 * Used by: PersonalizeDialog.
 */
export function PersonalizeStepBody({
  id,
  composer
}: {
  id: PersonalizeStep
  composer: ComposerChoice
}): ReactElement {
  const { t } = useI18n()
  const { title, help, body } = STEPS[id]
  return (
    <>
      <DialogContentText>{t(help)}</DialogContentText>
      <Typography variant="subtitle2" component="h3">
        {t(title)}
      </Typography>
      {body(composer)}
    </>
  )
}
