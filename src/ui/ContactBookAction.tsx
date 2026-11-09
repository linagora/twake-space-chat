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

type Contacts = ChatApp['contacts']
type Result<K extends 'addContact' | 'removeContact'> = Promise<Awaited<
  ReturnType<NonNullable<Contacts[K]>>
> | null>

/** Takes the person out of the address book; null without one. */
function removeContact(
  app: ChatApp,
  contactId: string
): Result<'removeContact'> {
  return (
    app.contacts.removeContact?.(contactId, 'pointer') ?? Promise.resolve(null)
  )
}

/** Puts the person in the address book; null without one. */
function addContact(
  app: ChatApp,
  userId: string,
  name: string
): Result<'addContact'> {
  return (
    app.contacts.addContact?.(
      // Their Matrix name may be longer than a name typed here (D351)
      { userId, displayName: name.trim().slice(0, MAX_NAME_LENGTH) },
      'pointer'
    ) ?? Promise.resolve(null)
  )
}

/**
 * « Add to contacts », or « Remove from contacts » once added: a row of the
 * card of a person, above « Share contact ». Nothing without an address book
 * (ToM).
 *
 * How it works: the change is a TanStack mutation, the row disabled while it
 * runs; once done the address book is read again, and an addition is said
 * aloud by the toast host of the app (`showToast`: the row alone would change
 * otherwise). A refusal goes to `onFailed`.
 *
 * Used by: ProfilePanel, in PersonContact.
 */
export function ContactBookAction({
  userId,
  name,
  onFailed
}: {
  userId: string
  name: string
  onFailed: (error: string | undefined) => void
}): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const contactId = useContactId(userId)
  const changeContact = useMutation({
    mutationFn: () =>
      contactId ? removeContact(app, contactId) : addContact(app, userId, name),
    onSuccess: result => {
      if (result?.ok === false) onFailed(result.error)
      else {
        if (result && contactId === undefined)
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
  if (!app.contacts.addContact) return null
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
