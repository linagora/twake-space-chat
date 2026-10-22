import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { FormControlLabel, Switch, Typography } from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'
import { SettingHelper } from '@/ds/SettingsSection/SettingsSection'
import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'

/**
 * Whether the assistant may read the messages of the user in channels and
 * offer them actions (D74, D139). Null while ToM has not answered.
 */
export function useAssistantSuggestions(): boolean | null {
  const { app, accountKey } = useChatApp()
  const { data } = useQuery({
    queryKey: chatKeys.assistantSuggestions(accountKey),
    queryFn: () => app.assistant.fetchSuggestions?.() ?? null,
    enabled: app.assistant.fetchSuggestions !== null
  })
  return data ?? null
}

/** The switch of the suggestions of the assistant, for the settings (D139). */
export function AssistantSuggestionsSetting(): ReactElement | null {
  const { t } = useI18n()
  const size = useDense() ? 'small' : 'medium'
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const queryKey = chatKeys.assistantSuggestions(accountKey)
  const current = useAssistantSuggestions()
  const save = useMutation({
    mutationFn: (enabled: boolean) =>
      app.assistant.setSuggestions
        ? app.assistant.setSuggestions(enabled, 'pointer')
        : Promise.resolve(null),
    onSettled: () => queryClient.invalidateQueries({ queryKey })
  })
  if (current === null) return null

  return (
    <Stack gap={1}>
      <FormControlLabel
        control={
          <Switch
            size={size}
            checked={save.isPending ? save.variables : current}
            slotProps={{
              input: { 'data-testid': 'toggle-suggestions' } as object
            }}
            onChange={(_event, checked) => {
              save.mutate(checked)
            }}
          />
        }
        label={t('assistantSuggestions.label')}
      />
      <SettingHelper>{t('assistantSuggestions.help')}</SettingHelper>
      {save.data && !save.data.ok ? (
        <Typography variant="body2" color="error" role="alert">
          {t('assistantSuggestions.failed')}
        </Typography>
      ) : null}
    </Stack>
  )
}
