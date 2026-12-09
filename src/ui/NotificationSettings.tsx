import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, type ReactElement } from 'react'

import { FormControlLabel, Switch } from '@linagora/twake-mui'

import { type NotificationSettings as Levels } from '@/domain/notifications'
import { useDense } from '@/ds/Density/Density'
import { ProfileChoices } from '@/ds/ProfileCard/ProfileCard'
import { SettingsSection } from '@/ds/SettingsSection/SettingsSection'

import { NotificationDeviceSection } from './NotificationDeviceSection'
import { NotificationScheduleSection } from './NotificationScheduleSection'
import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'

type Kind = 'directMessages' | 'groups'
type Switches = 'mentionsOfMe' | 'invitations' | 'memberEvents' | 'notices'
const SWITCHES: Switches[] = [
  'mentionsOfMe',
  'invitations',
  'memberEvents',
  'notices'
]

/** The defaults of the account: what direct and group rooms tell. */
export function NotificationSettings(): ReactElement {
  const { t } = useI18n()
  const size = useDense() ? 'small' : 'medium'
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const labelId = useId()
  const queryKey = chatKeys.notificationSettings(accountKey)
  const { data: settings } = useQuery({
    queryKey,
    queryFn: () => app.notifications.fetchNotificationSettings()
  })
  const save = useMutation({
    mutationFn: (next: Levels) =>
      app.notifications.saveNotificationSettings(next, 'pointer'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey })
  })

  const choice = (kind: Kind): ReactElement => (
    <SettingsSection
      id={`${labelId}-${kind}`}
      title={t(`notifications.${kind}`)}
    >
      <ProfileChoices
        labelledBy={`${labelId}-${kind}`}
        value={settings?.[kind] ?? 'all'}
        disabled={!settings || save.isPending}
        choices={(['all', 'mentions'] as const).map(level => ({
          value: level,
          label: t(`notifications.${level}`),
          testId: `${kind}-${level}`
        }))}
        onChange={value => {
          if (settings && (value === 'all' || value === 'mentions')) {
            save.mutate({ ...settings, [kind]: value })
          }
        }}
      />
    </SettingsSection>
  )

  return (
    <>
      {choice('directMessages')}
      {choice('groups')}
      <SettingsSection title={t('notifications.events')}>
        {SWITCHES.map(key => (
          <FormControlLabel
            key={key}
            disabled={!settings || save.isPending}
            control={
              <Switch
                size={size}
                checked={settings?.[key] ?? false}
                slotProps={{
                  input: { 'data-testid': `rule-${key}` } as object
                }}
                onChange={(_event, checked) => {
                  if (settings) save.mutate({ ...settings, [key]: checked })
                }}
              />
            }
            label={t(`notifications.${key}`)}
          />
        ))}
      </SettingsSection>
      <NotificationScheduleSection />
      <NotificationDeviceSection />
    </>
  )
}
