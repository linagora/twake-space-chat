import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, type ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  FormLabel,
  Radio,
  RadioGroup
} from '@linagora/twake-mui'

import { type NotificationSettings } from '@/domain/notifications'
import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

type Kind = keyof NotificationSettings

/** The defaults of the account: what direct and group rooms tell. */
export function NotificationSettingsDialog({
  open,
  onClose
}: {
  open: boolean
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const titleId = useId()
  const queryKey = ['notificationSettings', accountKey]
  const { data: settings } = useQuery({
    queryKey,
    queryFn: () => app.fetchNotificationSettings(),
    enabled: open
  })
  const save = useMutation({
    mutationFn: (next: NotificationSettings) =>
      app.saveNotificationSettings(next, 'pointer'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey })
  })

  const choice = (kind: Kind): ReactElement => (
    <FormControl disabled={!settings || save.isPending}>
      <FormLabel id={`${titleId}-${kind}`}>
        {t(`notifications.${kind}`)}
      </FormLabel>
      <RadioGroup
        aria-labelledby={`${titleId}-${kind}`}
        value={settings?.[kind] ?? 'all'}
        onChange={(_event, value) => {
          if (settings && (value === 'all' || value === 'mentions')) {
            save.mutate({ ...settings, [kind]: value })
          }
        }}
      >
        <FormControlLabel
          value="all"
          control={
            <Radio
              slotProps={{ input: { 'data-testid': `${kind}-all` } as object }}
            />
          }
          label={t('notifications.all')}
        />
        <FormControlLabel
          value="mentions"
          control={
            <Radio
              slotProps={{
                input: { 'data-testid': `${kind}-mentions` } as object
              }}
            />
          }
          label={t('notifications.mentions')}
        />
      </RadioGroup>
    </FormControl>
  )

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="small"
      aria-labelledby={titleId}
    >
      <DialogTitle id={titleId}>{t('notifications.title')}</DialogTitle>
      <DialogContent>
        <Stack gap={2}>
          {choice('directMessages')}
          {choice('groups')}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.close')}</Button>
      </DialogActions>
    </Dialog>
  )
}
