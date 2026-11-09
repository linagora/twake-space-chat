// The « … » menu of the profile of a person (D188, D197): what the user does
// with that person, outside a room. The Contact info of a direct message has
// the menu of its room instead (InfoPanel).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import { Icon, PersonAdd, Trash } from '@linagora/twake-icons'
import {
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Snackbar,
  Typography
} from '@linagora/twake-mui'

import { MAX_NAME_LENGTH } from '@/domain/text'

import { EmailMenuItem } from './PersonCard'
import { useChatApp } from './chatAppContext'
import { addressBookQuery } from './queries'
import { useI18n } from './useI18n'

/**
 * The id of a person in the address book of the user, if they are in it.
 *
 * How it works: reads the address book through its TanStack query, shared
 * with every screen that reads it (absent without ToM).
 *
 * Used by: ProfilePanel (« Edit »), PersonMenu.
 */
export function useContactId(userId: string): string | undefined {
  const { app, accountKey } = useChatApp()
  // The people of the organisation are listed but not the user's own: they
  // can be added, and removed once added
  const { data: addressBook = [] } = useQuery(addressBookQuery(app, accountKey))
  return addressBook.find(contact => contact.userId === userId)?.contactId
}

/**
 * The menu of the More tile of a profile: Mention (not in a direct room: the
 * user already writes to that person, D197), the e-mail ToM knows, and add
 * to or remove from the address book.
 *
 * How it works: the address book change is a TanStack mutation; once it is
 * done the address book is read again, and an addition is said aloud in a
 * snackbar (the row of the menu alone would change otherwise).
 *
 * Used by: ProfilePanel.
 */
export function PersonMenu({
  anchor,
  userId,
  name,
  mentionName,
  email,
  isDirect,
  onMention,
  onFailed,
  onClose
}: {
  anchor: HTMLElement | null
  userId: string
  name: string
  /** The name put in the composer by Mention. */
  mentionName: string
  email: string | undefined
  isDirect: boolean
  onMention: (person: { userId: string; name: string }) => void
  onFailed: (error: string | undefined) => void
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const [isContactAdded, setIsContactAdded] = useState(false)
  const contactId = useContactId(userId)
  const changeContact = useMutation({
    mutationFn: () =>
      contactId
        ? (app.contacts.removeContact?.(contactId, 'pointer') ??
          Promise.resolve(null))
        : (app.contacts.addContact?.(
            // Their Matrix name may be longer than a name typed here (D351)
            { userId, displayName: name.trim().slice(0, MAX_NAME_LENGTH) },
            'pointer'
          ) ?? Promise.resolve(null)),
    onSuccess: result => {
      if (result?.ok === false) onFailed(result.error)
      else {
        if (result && contactId === undefined) setIsContactAdded(true)
        void queryClient.invalidateQueries({
          queryKey: addressBookQuery(app, accountKey).queryKey
        })
      }
    }
  })

  return (
    <>
      <Menu anchorEl={anchor} open={anchor !== null} onClose={onClose}>
        {isDirect ? null : (
          <MenuItem
            data-testid="profile-mention"
            onClick={() => {
              onClose()
              onMention({ userId, name: mentionName })
            }}
          >
            <ListItemIcon>
              <Typography component="span" aria-hidden>
                @
              </Typography>
            </ListItemIcon>
            <ListItemText primary={t('profile.mention')} />
          </MenuItem>
        )}
        {email ? <EmailMenuItem email={email} onDone={onClose} /> : null}
        {app.contacts.addContact ? (
          <MenuItem
            data-testid="profile-contact"
            disabled={changeContact.isPending}
            onClick={() => {
              onClose()
              changeContact.mutate()
            }}
          >
            <ListItemIcon>
              <Icon icon={contactId ? Trash : PersonAdd} />
            </ListItemIcon>
            <ListItemText
              primary={
                contactId ? t('profile.removeContact') : t('profile.addContact')
              }
            />
          </MenuItem>
        ) : null}
      </Menu>
      <Snackbar
        open={isContactAdded}
        autoHideDuration={4000}
        message={t('profile.contactAdded', { name })}
        data-testid="contact-added"
        onClose={() => {
          setIsContactAdded(false)
        }}
      />
    </>
  )
}
