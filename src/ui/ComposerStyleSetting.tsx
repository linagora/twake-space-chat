import { type ReactElement } from 'react'

import { SettingsSection } from '@/ds/SettingsSection/SettingsSection'

import { ComposerStyleCards } from './PreferenceCards'
import { useI18n } from './useI18n'

export function ComposerStyleSetting(): ReactElement {
  const { t } = useI18n()
  return (
    <SettingsSection title={t('display.composerStyle')}>
      <ComposerStyleCards testIdPrefix="composer-style" />
    </SettingsSection>
  )
}
