import { type ReactElement } from 'react'

import { FormControlLabel, Switch } from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'

import { useChatApp } from './chatAppContext'
import { useDevFlag } from './devFlags'
import { useI18n } from './useI18n'

/**
 * Content of the Development section of the Settings: the trial switches of
 * this device. The flag is read through useDevFlag, so no reload is needed.
 *
 * Used by: SettingsScreen
 */
export function DevelopmentSettings(): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const size = useDense() ? 'small' : 'medium'
  const [meetIframe, setMeetIframe] = useDevFlag('meetIframe')
  return (
    <FormControlLabel
      control={
        <Switch
          size={size}
          checked={meetIframe}
          slotProps={{
            input: { 'data-testid': 'toggle-dev-meet-iframe' } as object
          }}
          onChange={(_event, checked) => {
            setMeetIframe(checked)
            app.tracking.trackUiAction({
              name: 'dev_flag_changed',
              flag: 'meet_iframe',
              value: checked,
              input: 'pointer'
            })
          }}
        />
      }
      label={t('settings.devMeetIframe')}
    />
  )
}
