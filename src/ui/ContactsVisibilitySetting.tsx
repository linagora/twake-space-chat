import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import {
  FormControlLabel,
  Radio,
  RadioGroup,
  Typography
} from '@linagora/twake-mui'

import {
  CONTACTS_VISIBILITIES,
  parseContactsVisibility
} from '@/domain/contactsVisibility'
import { SettingsSection } from '@/ds/SettingsSection/SettingsSection'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'

/**
 * Who sees the e-mail and phone of the user in ToM (D78): nobody, their
 * contacts, or everyone. Absent without ToM or when it does not answer.
 */
export function ContactsVisibilitySetting(): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const queryKey = chatKeys.contactsVisibility(accountKey)
  const { data: current } = useQuery({
    queryKey,
    queryFn: () => app.contacts.fetchContactsVisibility?.() ?? null,
    enabled: app.contacts.fetchContactsVisibility !== null
  })
  const save = useMutation({
    mutationFn: async (value: string) => {
      const visibility = parseContactsVisibility(value)
      return visibility && app.contacts.setContactsVisibility
        ? app.contacts.setContactsVisibility(visibility, 'pointer')
        : null
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey })
  })
  if (!current) return null

  return (
    <SettingsSection
      id="contacts-visibility-label"
      title={t('contactsVisibility.title')}
      data-testid="contacts-visibility"
    >
      <RadioGroup
        aria-labelledby="contacts-visibility-label"
        value={current}
        onChange={(_event, value) => {
          save.mutate(value)
        }}
      >
        {CONTACTS_VISIBILITIES.map(choice => (
          <FormControlLabel
            key={choice}
            value={choice}
            control={
              <Radio
                slotProps={{
                  input: { 'data-testid': `visibility-${choice}` } as object
                }}
              />
            }
            label={t(`contactsVisibility.${choice}`)}
          />
        ))}
      </RadioGroup>
      {save.data && !save.data.ok ? (
        <Typography variant="body2" color="error" role="alert">
          {t('contactsVisibility.failed')}
        </Typography>
      ) : null}
    </SettingsSection>
  )
}
