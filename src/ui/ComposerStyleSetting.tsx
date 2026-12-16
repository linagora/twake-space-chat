import { type ReactElement } from 'react'

import { SettingsSection } from '@/ds/SettingsSection/SettingsSection'

import { ComposerStyleCards } from './PreferenceCards'
import { useI18n } from './useI18n'

/**
 * The composer of the message field (D681): the new one, a row of small
 * tools under the text (the default), or the classic one, the formats bar
 * over the text and the round Send button beside the field. Each card shows
 * its composer; the choice is kept by `ComposerStyleCards`.
 *
 * Used by: AppearanceSettings.
 */
export function ComposerStyleSetting(): ReactElement {
  const { t } = useI18n()
  return (
    <SettingsSection title={t('display.composerStyle')}>
      <ComposerStyleCards testIdPrefix="composer-style" source="settings" />
    </SettingsSection>
  )
}
