import { type ReactElement } from 'react'

import { IconAction } from '@/ds/IconAction/IconAction'
import { DarkMode, DarkModeOutlined } from '@/ds/icons'

import { useChatApp } from './chatAppContext'
import { saveStatusPreset } from './displayPreferences'
import { useDoNotDisturb, useSaveDoNotDisturb } from './useDoNotDisturb'
import { useI18n } from './useI18n'

/**
 * « Do not disturb » of the account: a moon of the room list header, filled
 * while on, outlined while off (D650). On, no notification and no window for
 * an incoming call, and the status says Do not disturb (D439).
 *
 * How it works: the moon shows the master push rule of the account, read
 * with `useDoNotDisturb` (unknown counts as off); a press saves the opposite
 * with `useSaveDoNotDisturb`. Once the server took it, the status preset
 * follows (on: `dnd`; off: back to `available`) and the change is tracked as
 * the other display settings. A refusal leaves everything as it was.
 *
 * Used by: RoomList, in the header of the list, left of the create pen.
 */
export function DoNotDisturbToggle(): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const isOn = useDoNotDisturb() === true
  const saveDoNotDisturb = useSaveDoNotDisturb()
  const Moon = isOn ? DarkMode : DarkModeOutlined
  const toggle = async (): Promise<void> => {
    const next = !isOn
    if (!(await saveDoNotDisturb(next))) return
    const preset = next ? 'dnd' : 'available'
    saveStatusPreset(preset)
    void app.profile.setPreset?.(preset, 'pointer')
    app.tracking.trackUiAction({
      name: 'display_setting_changed',
      setting: 'do_not_disturb',
      value: String(next),
      input: 'pointer'
    })
  }
  return (
    <IconAction
      size="small"
      color="primary"
      label={t('status.dnd')}
      aria-pressed={isOn}
      data-testid="nav-dnd"
      onClick={() => {
        void toggle()
      }}
    >
      <Moon width={20} height={20} fill="currentColor" aria-hidden />
    </IconAction>
  )
}
