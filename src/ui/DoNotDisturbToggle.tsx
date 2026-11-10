import { type ReactElement } from 'react'

import { IconAction } from '@/ds/IconAction/IconAction'
import { DarkMode, DarkModeOutlined } from '@/ds/icons'

import { useChatApp } from './chatAppContext'
import {
  saveDisplayPreferences,
  saveStatusPreset,
  useDisplayPreferences
} from './displayPreferences'
import { useI18n } from './useI18n'

/**
 * « Do not disturb » of this device: a moon beside the bell, filled while on,
 * outlined while off. On, no window shows for an incoming call (the call
 * still shows in its room) and the status says Do not disturb (D439).
 *
 * How it works: the choice is a display preference of the device, read with
 * `useDisplayPreferences`; a press saves it, moves the status preset with it
 * (on: `dnd`; off: back to `available` if it was `dnd`, else unchanged) and
 * tracks it as the other display settings.
 *
 * Used by: RoomList, in the header of the list, left of the bell.
 */
export function DoNotDisturbToggle(): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const display = useDisplayPreferences()
  const isOn = display.doNotDisturb
  const Moon = isOn ? DarkMode : DarkModeOutlined
  return (
    <IconAction
      size="small"
      color="primary"
      label={t('status.dnd')}
      aria-pressed={isOn}
      data-testid="nav-dnd"
      onClick={() => {
        const doNotDisturb = !isOn
        saveDisplayPreferences({ doNotDisturb })
        const preset = doNotDisturb
          ? 'dnd'
          : display.statusPreset === 'dnd'
            ? 'available'
            : display.statusPreset
        saveStatusPreset(preset)
        void app.profile.setPreset?.(preset, 'pointer')
        app.tracking.trackUiAction({
          name: 'display_setting_changed',
          setting: 'do_not_disturb',
          value: String(doNotDisturb),
          input: 'pointer'
        })
      }}
    >
      <Moon width={20} height={20} fill="currentColor" aria-hidden />
    </IconAction>
  )
}
