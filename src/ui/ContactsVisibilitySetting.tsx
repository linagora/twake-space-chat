import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import { RadioGroup } from '@linagora/twake-mui'

import {
  CONTACTS_VISIBILITIES,
  type ContactsVisibility,
  parseContactsVisibility
} from '@/domain/contactsVisibility'
import { ProfileCard, ProfileChoice } from '@/ds/ProfileCard/ProfileCard'
import { SettingsSection } from '@/ds/SettingsSection/SettingsSection'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { showToast } from './toasts'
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
    // ToM may not answer a re-read (null): the value known stays on screen,
    // so that the section never disappears and comes back (#1256)
    queryFn: async () =>
      (await app.contacts.fetchContactsVisibility?.()) ??
      queryClient.getQueryData<ContactsVisibility>(
        chatKeys.contactsVisibility(accountKey)
      ) ??
      null,
    enabled: app.contacts.fetchContactsVisibility !== null
  })
  const failed = (): void => {
    showToast({ message: t('contactsVisibility.failed'), isError: true })
  }
  // The choice being saved: checked at once, before ToM has answered
  const [picked, setPicked] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: async (value: string) => {
      const visibility = parseContactsVisibility(value)
      return visibility && app.contacts.setContactsVisibility
        ? app.contacts.setContactsVisibility(visibility, 'pointer')
        : null
    },
    onSuccess: (result, value) => {
      if (result?.ok === false) {
        failed()
        return
      }
      queryClient.setQueryData(queryKey, parseContactsVisibility(value))
    },
    onError: failed,
    // Refused or failed: dropping the pick shows the old choice again
    onSettled: () => {
      setPicked(null)
      return queryClient.invalidateQueries({ queryKey })
    }
  })
  if (!current) return null

  return (
    <SettingsSection
      id="contacts-visibility-label"
      title={t('contactsVisibility.title')}
      data-testid="contacts-visibility"
    >
      <ProfileCard>
        <RadioGroup
          aria-labelledby="contacts-visibility-label"
          value={picked ?? current}
          onChange={(_event, value) => {
            setPicked(value)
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
    </SettingsSection>
  )
}
