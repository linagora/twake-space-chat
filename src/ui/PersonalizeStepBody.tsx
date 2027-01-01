import { type ReactElement } from 'react'

import {
  FormControlLabel,
  OptionCards,
  Radio,
  RadioGroup,
  type PersonalizeStep as DialogStep
} from '@linagora/twake-mui'

import { type ComposerStyle } from '@/domain/composerStyle'
import { type PersonalizeStep } from '@/domain/personalizedSteps'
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
          'data-testid': `personalize-${choice}`,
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
        'data-testid': `personalize-${choice}`,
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

function ThemeStep(): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const themeMode = useThemeMode()
  return (
    <TwoColumns>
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

export interface ComposerChoice {
  value: ComposerStyle
  onChange: (style: ComposerStyle) => void
}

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
  'composer-choice-2': {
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

/** The steps of the dialog, in the order of `ids` */
export function usePersonalizeSteps(
  ids: readonly PersonalizeStep[],
  composer: ComposerChoice,
  saveComposer: () => void
): DialogStep[] {
  const { t } = useI18n()
  return ids.map(id => ({
    id,
    title: t(STEPS[id].title),
    description: t(STEPS[id].help),
    content: STEPS[id].body(composer),
    ...(id === 'composer-choice-2' ? { onLeave: saveComposer } : {})
  }))
}
