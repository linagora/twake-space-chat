import { type ReactElement } from 'react'

import { IconAction } from '@/ds/IconAction/IconAction'
import { NotificationsOff, NotificationsOutlined } from '@/ds/icons'

import { useChatApp } from './chatAppContext'
import { saveStatusPreset } from './displayPreferences'
import { useDoNotDisturb, useSaveDoNotDisturb } from './useDoNotDisturb'
import { useI18n } from './useI18n'

export function DoNotDisturbToggle(): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const isOn = useDoNotDisturb() === true
  const saveDoNotDisturb = useSaveDoNotDisturb()
  const Bell = isOn ? NotificationsOff : NotificationsOutlined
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
      <Bell width={20} height={20} fill="currentColor" aria-hidden />
    </IconAction>
  )
}
