import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { Icon, PersonAdd, Trash } from '@linagora/twake-icons'

import { type ChatApp } from '@/app/createChatApp'
import { MAX_NAME_LENGTH } from '@/domain/text'
import { PanelAction } from '@/ds/PanelCard/PanelCard'

import { useChatApp } from './chatAppContext'
import { addressBookQuery } from './queries'
import { showToast } from './toasts'
import { useI18n } from './useI18n'

export function useContactId(userId: string): string | undefined {
  const { app, accountKey } = useChatApp()
  const { data: addressBook = [] } = useQuery(addressBookQuery(app, accountKey))
  return addressBook.find(contact => contact.userId === userId)?.contactId
}

export function contactNameOf({
  peer,
  view
}: {
  peer?: { name: string; matrixName?: string | undefined } | null | undefined
  view?: { info: { name: string } } | null | undefined
}): string {
  return peer?.matrixName ?? peer?.name ?? view?.info.name ?? ''
}

type Contacts = ChatApp['contacts']
type AddContact = NonNullable<Contacts['addContact']>
type RemoveContact = NonNullable<Contacts['removeContact']>

function addTrimmed(
  addContact: AddContact,
  userId: string,
  name: string
): ReturnType<AddContact> {
  return addContact(
    { userId, displayName: name.trim().slice(0, MAX_NAME_LENGTH) },
    'pointer'
  )
}

export function ContactBookAction(props: {
  userId: string
  name: string
  onFailed: (error: string | undefined) => void
}): ReactElement | null {
  const { app } = useChatApp()
  const { addContact, removeContact } = app.contacts
  if (!addContact || !removeContact) return null
  return (
    <ContactBookRow
      {...props}
      addContact={addContact}
      removeContact={removeContact}
    />
  )
}

function ContactBookRow({
  userId,
  name,
  onFailed,
  addContact,
  removeContact
}: {
  userId: string
  name: string
  onFailed: (error: string | undefined) => void
  addContact: AddContact
  removeContact: RemoveContact
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const contactId = useContactId(userId)
  const changeContact = useMutation({
    mutationFn: () =>
      contactId
        ? removeContact(contactId, 'pointer')
        : addTrimmed(addContact, userId, name),
    onSuccess: result => {
      if (!result.ok) onFailed(result.error)
      else {
        if (contactId === undefined)
          showToast({
            message: t('profile.contactAdded', { name }),
            testId: 'contact-added'
          })
        void queryClient.invalidateQueries({
          queryKey: addressBookQuery(app, accountKey).queryKey
        })
      }
    }
  })
  return (
    <PanelAction
      data-testid="profile-contact"
      icon={<Icon icon={contactId ? Trash : PersonAdd} />}
      label={contactId ? t('profile.removeContact') : t('profile.addContact')}
      disabled={changeContact.isPending}
      onClick={() => {
        changeContact.mutate()
      }}
    />
  )
}
