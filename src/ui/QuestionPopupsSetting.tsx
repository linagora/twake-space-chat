import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { FormControlLabel, Switch, Typography } from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'
import { SettingHelper } from '@/ds/SettingsSection/SettingsSection'
import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from './chatAppContext'
import { chatKeys, syncStateQuery } from './queries'
import { useI18n } from './useI18n'

/**
 * Whether the questions of the assistant float over the app (D193): on
 * unless the user turned it off. Null until the first sync brought the
 * account data (or showed it absent), so that nothing is guessed before.
 */
export function useQuestionPopups(): boolean | null {
  const { app, accountKey } = useChatApp()
  const { data: syncState } = useQuery(syncStateQuery(app, accountKey))
  const { data } = useQuery({
    queryKey: chatKeys.questionPopups(accountKey),
    queryFn: () => app.assistant.fetchQuestionPopups(),
    enabled: syncState === 'ready'
  })
  return data ?? null
}

/** The switch of the pop-up of the questions, in Settings › Assistant. */
export function QuestionPopupsSetting(): ReactElement | null {
  const { t } = useI18n()
  const size = useDense() ? 'small' : 'medium'
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const current = useQuestionPopups()
  const save = useMutation({
    mutationFn: (isEnabled: boolean) =>
      app.assistant.saveQuestionPopups(isEnabled, 'pointer'),
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: chatKeys.questionPopups(accountKey)
      })
  })
  if (app.assistant.watchQuestions === null) return null

  return (
    <Stack gap={1}>
      <FormControlLabel
        control={
          <Switch
            size={size}
            checked={save.isPending ? save.variables : current !== false}
            disabled={current === null}
            slotProps={{
              input: { 'data-testid': 'toggle-question-popups' } as object
            }}
            onChange={(_event, checked) => {
              save.mutate(checked)
            }}
          />
        }
        label={t('assistantQuestionPopups.label')}
      />
      <SettingHelper>{t('assistantQuestionPopups.help')}</SettingHelper>
      {save.data && !save.data.ok ? (
        <Typography variant="body2" color="error" role="alert">
          {t('assistantQuestionPopups.failed')}
        </Typography>
      ) : null}
    </Stack>
  )
}
