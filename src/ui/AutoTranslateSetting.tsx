import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type ReactElement, type ReactNode } from 'react'

import {
  FormControlLabel,
  MenuItem,
  Switch,
  TextField
} from '@linagora/twake-mui'

import { TRANSLATE_PROMPTS, type ScribePrompt } from '@/domain/scribe'
import { useDense } from '@/ds/Density/Density'
import {
  SettingHelper,
  SettingsSection
} from '@/ds/SettingsSection/SettingsSection'
import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from './chatAppContext'
import { autoTranslateQuery } from './queries'
import { showToast } from './toasts'
import { useI18n } from './useI18n'

/** The translate prompt of the language of the screen, else English. */
function promptOfLanguage(lang: string): ScribePrompt {
  const prompt: Partial<Record<string, ScribePrompt>> = {
    fr: 'translate-french',
    de: 'translate-german',
    es: 'translate-spanish',
    it: 'translate-italian',
    ru: 'translate-russian',
    vi: 'translate-vietnamese'
  }
  return prompt[lang.slice(0, 2)] ?? 'translate-english'
}

/**
 * The automatic translation of received messages by the Scribe (D617): a
 * switch, off by default, and, only while it is on, the language and its
 * help, in the display settings. Shown only where the workplace has a Scribe.
 *
 * How it works: the choice lives in the account data, read with the same
 * TanStack Query as the panes (`autoTranslateQuery`) and written through
 * `app.notifications.saveAutoTranslate`; a refusal shows in a toast.
 * `children` (the autoplay switch) end the section, and show alone without
 * a Scribe.
 *
 * Used by: AppearanceSettings, under the language.
 */
export function AutoTranslateSetting({
  children
}: {
  children?: ReactNode
}): ReactElement {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const size = useDense() ? 'small' : 'medium'
  const queryClient = useQueryClient()
  const { data: current = null } = useQuery({
    ...autoTranslateQuery(app, accountKey),
    enabled: app.scribe !== null
  })
  const save = useMutation({
    mutationFn: (prompt: ScribePrompt | null) =>
      app.notifications.saveAutoTranslate(prompt, 'pointer'),
    onSuccess: result => {
      if (!result.ok)
        showToast({ message: t('autoTranslate.failed'), isError: true })
    },
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: autoTranslateQuery(app, accountKey).queryKey
      })
  })
  if (app.scribe === null) return <>{children}</>
  // Shown at once, before the account data echoes it
  const prompt = (save.isPending ? save.variables : current) ?? null
  return (
    <SettingsSection title={t('autoTranslate.title')}>
      <Stack gap={1} align="start">
        <FormControlLabel
          control={
            <Switch
              size={size}
              checked={prompt !== null}
              slotProps={{
                input: { 'data-testid': 'toggle-auto-translate' } as object
              }}
              onChange={(_event, checked) => {
                save.mutate(checked ? promptOfLanguage(lang) : null)
              }}
            />
          }
          label={t('autoTranslate.label')}
        />
        {prompt === null ? null : (
          <>
            <TextField
              select
              size={size}
              label={t('autoTranslate.language')}
              value={prompt}
              slotProps={{
                htmlInput: { 'data-testid': 'auto-translate-language' }
              }}
              onChange={event => {
                const picked = TRANSLATE_PROMPTS.find(
                  name => name === event.target.value
                )
                if (picked) save.mutate(picked)
              }}
            >
              {TRANSLATE_PROMPTS.map(name => (
                <MenuItem
                  key={name}
                  value={name}
                  data-testid="auto-translate-option"
                >
                  {t(`scribe.option.${name}`)}
                </MenuItem>
              ))}
            </TextField>
            <SettingHelper>{t('autoTranslate.help')}</SettingHelper>
          </>
        )}
        {children}
      </Stack>
    </SettingsSection>
  )
}
