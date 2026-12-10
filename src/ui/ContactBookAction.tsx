// What the profile of a person (D188) does with the address book of the user.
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

/**
 * The id of a person in the address book of the user, if they are in it.
 *
 * How it works: reads the address book through its TanStack query, shared
 * with every screen that reads it (absent without ToM).
 *
 * Used by: ProfilePanel (« Edit »), ContactBookAction.
 */
export function useContactId(userId: string): string | undefined {
  const { app, accountKey } = useChatApp()
  // The people of the organisation are listed but not the user's own: they
  // can be added, and removed once added
  const { data: addressBook = [] } = useQuery(addressBookQuery(app, accountKey))
  return addressBook.find(contact => contact.userId === userId)?.contactId
}

/**
 * The name « Add to contacts » saves: the person's own Matrix name, never the
 * name a direct room may carry nor a nickname (D409).
 *
 * Used by: useAddContact of ChatPaneTop, InfoPanel.
 */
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

/** Puts the person in the address book. */
function addTrimmed(
  addContact: AddContact,
  userId: string,
  name: string
): ReturnType<AddContact> {
  return addContact(
    // Their Matrix name may be longer than a name typed here (D351)
    { userId, displayName: name.trim().slice(0, MAX_NAME_LENGTH) },
    'pointer'
  )
}

/**
 * « Add to contacts », or « Remove from contacts » once added: a row of the
 * card of a person, above « Share contact ». Nothing without an address book
 * (ToM).
 *
 * How it works: decides once whether the address book exists (both
 * `app.contacts.addContact` and `removeContact` are null without ToM), then
 * hands the defined functions to `ContactBookRow`, so that no later code has
 * to handle their absence.
 *
 * Used by: ProfilePanel and InfoPanel (direct message), in PersonContact.
 */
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

/**
 * The row itself, once the address book is known to exist.
 *
 * How it works: the change is a TanStack mutation, the row disabled while it
 * runs; once done the address book is read again, and an addition is said
 * aloud by the toast host of the app (`showToast`: the row alone would change
 * otherwise). A refusal goes to `onFailed`.
 */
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
