import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { COMPOSER_STYLES } from '@/domain/composerStyle'
import { ProfileChoices } from '@/ds/ProfileCard/ProfileCard'
import { SettingsSection } from '@/ds/SettingsSection/SettingsSection'

import { useChatApp } from './chatAppContext'
import { composerStyleQuery } from './queries'
import { showToast } from './toasts'
import { useComposerStyle } from './useComposerStyle'
import { useI18n } from './useI18n'

/**
 * The composer of the message field (D681): the new one, a row of small
 * tools under the text (the default), or the classic one, the formats bar
 * over the text and the round Send button beside the field.
 *
 * How it works: the choice lives in the account data (so it follows the user
 * to every device), read by `useComposerStyle` and written through
 * `app.notifications.saveComposerStyle`; a refusal shows in a toast.
 *
 * Used by: AppearanceSettings.
 */
export function ComposerStyleSetting(): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const current = useComposerStyle()
  const save = useMutation({
    mutationFn: (style: (typeof COMPOSER_STYLES)[number]) =>
      app.notifications.saveComposerStyle(style, 'pointer'),
    onSuccess: result => {
      if (!result.ok)
        showToast({ message: t('composerStyle.failed'), isError: true })
    },
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: composerStyleQuery(app, accountKey).queryKey
      })
  })
  // Shown at once, before the account data echoes it
  const style = save.isPending ? save.variables : current
  return (
    <SettingsSection title={t('display.composerStyle')}>
      <ProfileChoices
        label={t('display.composerStyle')}
        value={style}
        choices={COMPOSER_STYLES.map(choice => ({
          value: choice,
          label: t(`display.composerStyleChoice.${choice}`),
          testId: `composer-style-${choice}`
        }))}
        onChange={value => {
          const picked = COMPOSER_STYLES.find(choice => choice === value)
          if (picked) save.mutate(picked)
        }}
      />
    </SettingsSection>
  )
}
