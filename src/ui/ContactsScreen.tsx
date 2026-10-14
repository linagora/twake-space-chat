import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Icon, PersonAdd } from '@linagora/twake-icons'
import {
  Alert,
  List,
  ListItem,
  ListItemAvatar,
  ListItemButton,
  ListItemText,
  Typography
} from '@linagora/twake-mui'

import { parseInvitationTarget, type Contact } from '@/domain/contact'
import { CenteredState } from '@/ds/CenteredState/CenteredState'
import { Highlight } from '@/ds/Highlight/Highlight'
import { IconAction } from '@/ds/IconAction/IconAction'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { SearchField } from '@/ds/SearchField/SearchField'
import { Stack } from '@/ds/Stack/Stack'

import { FramedShell } from './AppFrame'
import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { addressBookQuery, sentInvitationsQuery } from './queries'
import { useI18n } from './useI18n'
import { usePresenceText } from './useStatus'

const matches = (contact: Contact, needle: string): boolean =>
  [contact.displayName, contact.userId, ...contact.emails]
    .join(' ')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .includes(needle)

/** Last seen (D179), or the e-mail when the server hides the presence. */
function ContactRow({
  contact,
  query,
  disabled,
  onOpen
}: {
  contact: Contact
  query: string
  disabled: boolean
  onOpen: () => void
}): ReactElement {
  const presence = usePresenceText(contact.userId)
  return (
    <ListItem disablePadding>
      <ListItemButton
        data-testid="contact"
        disabled={disabled}
        onClick={onOpen}
      >
        <ListItemAvatar>
          <PersonAvatar
            name={contact.displayName}
            mxcUrl={contact.avatarUrl}
            size={40}
          />
        </ListItemAvatar>
        <ListItemText
          primary={<Highlight text={contact.displayName} query={query} />}
          secondary={
            presence ?? (
              <Highlight
                text={contact.emails[0] ?? contact.userId}
                query={query}
              />
            )
          }
        />
      </ListItemButton>
    </ListItem>
  )
}

/**
 * The contacts of the user, as in the Flutter Twake Chat: the address book
 * of ToM (their contacts and their organisation), searched as typed; a
 * contact opens the direct conversation with them, an e-mail or a phone
 * number nobody has is invited.
 */
export function ContactsScreen(): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [query, setQuery] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const [notice, setNotice] = useState<{
    severity: 'success' | 'error'
    text: string
  } | null>(null)
  const { data: contacts = [], isPending } = useQuery(
    addressBookQuery(app, accountKey)
  )
  const { data: sent = [] } = useQuery(sentInvitationsQuery(app, accountKey))
  const open = useMutation({
    mutationFn: async (userId: string) => {
      const result = await app.rooms.startDirectChat(userId, 'pointer')
      if (!result.ok) throw new Error(result.error)
      return result.roomId
    },
    onSuccess: roomId => {
      void navigate(`/rooms/${encodeURIComponent(roomId)}`)
    },
    onError: () => {
      setNotice({ severity: 'error', text: t('contacts.openFailed') })
    }
  })
  const invitation = parseInvitationTarget(query)
  const invite = useMutation({
    mutationFn: async () => {
      if (!invitation || !app.contacts.inviteContact) return
      const result = await app.contacts.inviteContact(
        invitation.contact,
        'pointer'
      )
      if (!result.ok) throw new Error(result.error)
    },
    onSuccess: () => {
      setNotice({ severity: 'success', text: t('contacts.invited') })
      setQuery('')
      void queryClient.invalidateQueries({
        queryKey: ['sentInvitations', accountKey]
      })
    },
    onError: () => {
      setNotice({ severity: 'error', text: t('contacts.inviteFailed') })
    }
  })

  const needle = query
    .trim()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
  const shown = contacts.filter(contact => matches(contact, needle))
  const canInvite =
    invitation !== null &&
    app.contacts.inviteContact !== null &&
    shown.length === 0

  return (
    <FramedShell
      labels={{
        start: t('frame.contacts'),
        main: t('frame.contacts'),
        end: t('regions.details')
      }}
      narrowPane="start"
      start={
        <Stack grow data-testid="contacts">
          <PaneHeader
            level={1}
            focusKey="contacts"
            title={t('frame.contacts')}
            actions={
              // Invites by e-mail: the search takes the address, « Invite … » sends it
              <IconAction
                label={t('contacts.add')}
                data-testid="contacts-add"
                onClick={() => {
                  searchRef.current?.focus()
                }}
              >
                <Icon icon={PersonAdd} size={20} />
              </IconAction>
            }
          />
          <Stack paddingX={2} paddingY={0.5}>
            <SearchField
              placeholder={t('contacts.search')}
              value={query}
              onChange={event => {
                setQuery(event.target.value)
                setNotice(null)
              }}
              onClear={() => {
                setQuery('')
              }}
              componentsProps={{
                inputBase: {
                  inputRef: searchRef,
                  inputProps: { 'data-testid': 'contacts-search' }
                }
              }}
            />
          </Stack>
          {notice ? (
            <Stack paddingX={2} paddingY={1}>
              <Alert severity={notice.severity} role="status">
                {notice.text}
              </Alert>
            </Stack>
          ) : null}
          <Stack grow scroll>
            {canInvite ? (
              <List dense>
                <ListItem disablePadding>
                  <ListItemButton
                    data-testid="contacts-invite"
                    disabled={invite.isPending}
                    onClick={() => {
                      invite.mutate()
                    }}
                  >
                    <ListItemText
                      primary={t('contacts.invite', { contact: query.trim() })}
                    />
                  </ListItemButton>
                </ListItem>
              </List>
            ) : null}
            {isPending &&
            app.contacts.fetchAddressBook ? null : shown.length === 0 &&
              !canInvite ? (
              <Stack padding={3} textAlign="center">
                <Typography variant="body2" color="text.secondary">
                  {contacts.length === 0
                    ? t('contacts.none')
                    : t('contacts.noMatch')}
                </Typography>
              </Stack>
            ) : (
              <List dense>
                {shown.map(contact => (
                  <ContactRow
                    key={contact.userId}
                    contact={contact}
                    query={query}
                    disabled={open.isPending}
                    onOpen={() => {
                      open.mutate(contact.userId)
                    }}
                  />
                ))}
              </List>
            )}
            {sent.length > 0 && needle === '' ? (
              <Stack paddingY={1} data-testid="sent-invitations">
                <Stack paddingX={2} paddingY={0.5}>
                  <Typography variant="subtitle2" component="h2">
                    {t('contacts.sent')}
                  </Typography>
                </Stack>
                <List dense>
                  {sent.map(invitation => (
                    <ListItem key={invitation.id} data-testid="sent-invitation">
                      <ListItemText
                        primary={invitation.recipient}
                        secondary={t(`contacts.status.${invitation.status}`)}
                      />
                    </ListItem>
                  ))}
                </List>
              </Stack>
            ) : null}
          </Stack>
        </Stack>
      }
      main={<CenteredState text={t('contacts.pick')} />}
    />
  )
}
