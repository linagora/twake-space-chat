import { useId, useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  FormControlLabel,
  Radio,
  RadioGroup,
  Typography
} from '@linagora/twake-mui'

import { Stack } from '@/ds/Stack/Stack'
import { TwoColumns } from '@/ds/TwoColumns/TwoColumns'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { PersonalizePreview } from './PersonalizePreview'
import { useChatApp } from './chatAppContext'
import {
  saveDisplayPreferences,
  useDisplayPreferences
} from './displayPreferences'
import { useI18n } from './useI18n'
import { useThemeMode, type ThemeMode } from './useThemeMode'

/** Set once the dialog is closed: it shows once per browser. */
const DONE_KEY = 'twake-chat.personalized'

function isDone(): boolean {
  try {
    return localStorage.getItem(DONE_KEY) !== null
  } catch {
    // Blocked storage: never asked
    return true
  }
}

const THEME_MODES: readonly ThemeMode[] = ['system', 'light', 'dark']
const STEPS = ['density', 'order', 'theme'] as const

/**
 * The first visit of the web app asks how it should look (D261): the room
 * list compact or airy, by kind or by last activity, and the theme. Each
 * choice applies at once; the rest is in the Personalization settings.
 */
export function PersonalizeDialog(): ReactElement | null {
  const { t } = useI18n()
  const { app } = useChatApp()
  const navigate = useNavigate()
  const display = useDisplayPreferences()
  const themeMode = useThemeMode()
  const titleId = useId()
  const [isOpen, setIsOpen] = useState(() => !isDone())
  const [step, setStep] = useState(0)
  if (!isOpen) return null

  const close = (action: 'done' | 'more_options'): void => {
    try {
      localStorage.setItem(DONE_KEY, '1')
    } catch {
      // Asked again on the next visit
    }
    setIsOpen(false)
    app.tracking.trackUiAction({
      name: 'personalize_dialog_closed',
      action,
      input: 'pointer'
    })
    if (action === 'more_options') void navigate('/settings/appearance')
  }
  const choose = (setting: 'density' | 'room_order', value: string): void => {
    app.tracking.trackUiAction({
      name: 'display_setting_changed',
      setting,
      value,
      input: 'pointer'
    })
  }

  return (
    <Dialog
      open
      size="large"
      aria-labelledby={titleId}
      data-testid="personalize-dialog"
      onClose={() => {
        close('done')
      }}
    >
      <ClosableDialogTitle
        id={titleId}
        onClose={() => {
          close('done')
        }}
      >
        {t('personalize.title')}
      </ClosableDialogTitle>
      <DialogContent>
        <TwoColumns>
          <Stack gap={1}>
            <Typography
              variant="body2"
              color="text.secondary"
              data-testid="personalize-step"
            >
              {t('personalize.step', {
                current: step + 1,
                total: STEPS.length
              })}
            </Typography>
            <DialogContentText>{t('personalize.text')}</DialogContentText>
            {STEPS[step] === 'density' && (
              <>
                <Typography variant="subtitle2" component="h3">
                  {t('display.density')}
                </Typography>
                <RadioGroup
                  aria-label={t('display.density')}
                  value={display.density}
                  onChange={(_event, value) => {
                    const density =
                      value === 'compact' ? 'compact' : 'comfortable'
                    saveDisplayPreferences({ density })
                    choose('density', density)
                  }}
                >
                  {(['comfortable', 'compact'] as const).map(choice => (
                    <FormControlLabel
                      key={choice}
                      value={choice}
                      control={
                        <Radio
                          slotProps={{
                            input: {
                              'data-testid': `personalize-${choice}`
                            } as object
                          }}
                        />
                      }
                      label={t(`personalize.${choice}`)}
                    />
                  ))}
                </RadioGroup>
              </>
            )}
            {STEPS[step] === 'order' && (
              <>
                <Typography variant="subtitle2" component="h3">
                  {t('personalize.order')}
                </Typography>
                <RadioGroup
                  aria-label={t('personalize.order')}
                  value={display.roomOrder}
                  onChange={(_event, value) => {
                    const roomOrder =
                      value === 'sections' ? 'sections' : 'recent'
                    saveDisplayPreferences({ roomOrder })
                    choose('room_order', roomOrder)
                  }}
                >
                  {(['recent', 'sections'] as const).map(choice => (
                    <FormControlLabel
                      key={choice}
                      value={choice}
                      control={
                        <Radio
                          slotProps={{
                            input: {
                              'data-testid': `personalize-${choice}`
                            } as object
                          }}
                        />
                      }
                      label={t(`personalize.${choice}`)}
                    />
                  ))}
                </RadioGroup>
              </>
            )}
            {STEPS[step] === 'theme' && (
              <>
                <Typography variant="subtitle2" component="h3">
                  {t('personalize.theme')}
                </Typography>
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
              </>
            )}
          </Stack>
          <PersonalizePreview />
        </TwoColumns>
      </DialogContent>
      <DialogActions>
        <Button
          data-testid="personalize-more"
          onClick={() => {
            close('more_options')
          }}
        >
          {t('personalize.more')}
        </Button>
        {step > 0 && (
          <Button
            data-testid="personalize-back"
            onClick={() => {
              setStep(step - 1)
            }}
          >
            {t('personalize.back')}
          </Button>
        )}
        {step < STEPS.length - 1 ? (
          <Button
            variant="contained"
            data-testid="personalize-next"
            onClick={() => {
              setStep(step + 1)
            }}
          >
            {t('personalize.next')}
          </Button>
        ) : (
          <Button
            variant="contained"
            data-testid="personalize-done"
            onClick={() => {
              close('done')
            }}
          >
            {t('personalize.done')}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  )
}
