import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { FormControl, RadioGroup, Typography } from '@linagora/twake-mui'

import {
  CONTACTS_VISIBILITIES,
  parseContactsVisibility
} from '@/domain/contactsVisibility'
import { ProfileCard, ProfileChoice } from '@/ds/ProfileCard/ProfileCard'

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
    <FormControl data-testid="contacts-visibility">
      <Typography
        id="contacts-visibility-label"
        variant="subtitle1"
        component="h3"
        gutterBottom
      >
        {t('contactsVisibility.title')}
      </Typography>
      <ProfileCard>
        <RadioGroup
          aria-labelledby="contacts-visibility-label"
          value={current}
          onChange={(_event, value) => {
            save.mutate(value)
          }}
        >
          {CONTACTS_VISIBILITIES.map(choice => (
            <ProfileChoice
              key={choice}
              value={choice}
              label={t(`contactsVisibility.${choice}`)}
              inputTestId={`visibility-${choice}`}
            />
          ))}
        </RadioGroup>
      </ProfileCard>
      {save.data && !save.data.ok ? (
        <Typography variant="body2" color="error" role="alert">
          {t('contactsVisibility.failed')}
        </Typography>
      ) : null}
    </FormControl>
  )
}
