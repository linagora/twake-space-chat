import {
  useIsFetching,
  useMutation,
  useQuery,
  useQueryClient
} from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import {
  Alert,
  Button,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Typography
} from '@linagora/twake-mui'

import { parseInvitationTarget, type Contact } from '@/domain/contact'
import { CenteredState } from '@/ds/CenteredState/CenteredState'
import { IconAction } from '@/ds/IconAction/IconAction'
import { ListRows } from '@/ds/ListRow/ListRow'
import { LiveStatus } from '@/ds/LiveStatus/LiveStatus'
import { PaneSnackbar } from '@/ds/PaneSnackbar/PaneSnackbar'
import { SidebarHeader } from '@/ds/SidebarHeader/SidebarHeader'
import { Stack } from '@/ds/Stack/Stack'
import { PersonAddOutlined, ShareOutlined } from '@/ds/icons'

import { FramedShell } from './AppFrame'
import { ContactRow } from './ContactRow'
import { InviteDialog } from './InviteDialog'
import { NewContactDialog } from './NewContactDialog'
import { useChatApp } from './chatAppContext'
import { chatKeys, addressBookQuery, sentInvitationsQuery } from './queries'
import { contactSearchKey, useContactChoices } from './useContactChoices'
import { useI18n } from './useI18n'

/**
 * The contacts of the user, as in the Flutter Twake Chat: the address book
 * of ToM (their contacts and their organisation), searched as typed; a
 * contact opens the direct conversation with them, an e-mail or a phone
 * number nobody has is invited.
 */
export function ContactsList(): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [query, setQuery] = useState('')
  const [dialog, setDialog] = useState<'new' | 'invite' | null>(null)
  const [notice, setNotice] = useState<{
    severity: 'success' | 'error'
    text: string
    /** A contact of the user nobody answers to: offered for deletion. */
    contactId?: string
  } | null>(null)
  const { data: contacts = [], isPending } = useQuery(
    addressBookQuery(app, accountKey)
  )
  const { data: sent = [] } = useQuery(sentInvitationsQuery(app, accountKey))
  const open = useMutation({
    mutationFn: async (contact: Contact) => {
      const result = await app.rooms.startDirectChat(contact.userId, 'pointer')
      if (!result.ok) throw new Error(result.error)
      return result.roomId
    },
    onSuccess: roomId => {
      void navigate(`/rooms/${encodeURIComponent(roomId)}`)
    },
    onError: (error, contact) => {
      setNotice(
        error.message === 'unknown_user'
          ? {
              severity: 'error',
              text: t('contacts.unknownUser', { id: contact.userId }),
              contactId: contact.contactId
            }
          : { severity: 'error', text: t('contacts.openFailed') }
      )
    }
  })
  const remove = useMutation({
    mutationFn: async (contactId: string) => {
      const result = await app.contacts.removeContact?.(contactId, 'pointer')
      if (result?.ok === false) throw new Error(result.error)
    },
    onSuccess: () => {
      setNotice(null)
      void queryClient.invalidateQueries({
        queryKey: addressBookQuery(app, accountKey).queryKey
      })
      // The directory answers held for a search may name the contact too
      void queryClient.invalidateQueries({
        queryKey: chatKeys.contactsAll(accountKey)
      })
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
        queryKey: chatKeys.sentInvitations(accountKey)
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
  // The address book, then the directory from 2 letters, as the Create page
  const shown = useContactChoices(query)
  // « No match » only once the directory answered, as `ContactSections`
  const isSearching =
    useIsFetching({ queryKey: contactSearchKey(accountKey, query.trim()) }) > 0
  const canInvite =
    invitation !== null &&
    app.contacts.inviteContact !== null &&
    shown.length === 0

  return (
    <Stack grow data-testid="contacts">
      <SidebarHeader
        focusKey="contacts"
        title={t('frame.contacts')}
        actions={
          // Invites by e-mail: the search takes the address, « Invite … » sends it
          <>
            <IconAction
              size="small"
              color="primary"
              label={t('contacts.inviteFriend')}
              data-testid="contacts-share"
              onClick={() => {
                setDialog('invite')
              }}
            >
              <ShareOutlined
                width={20}
                height={20}
                fill="currentColor"
                aria-hidden
              />
            </IconAction>
            {app.contacts.addContact ? (
              <IconAction
                size="small"
                color="primary"
                label={t('contacts.add')}
                data-testid="contacts-add"
                onClick={() => {
                  setDialog('new')
                }}
              >
                <PersonAddOutlined
                  width={20}
                  height={20}
                  fill="currentColor"
                  aria-hidden
                />
              </IconAction>
            ) : null}
          </>
        }
        search={{
          placeholder: t('contacts.search'),
          value: query,
          onChange: event => {
            setQuery(event.target.value)
            setNotice(null)
          },
          onClear: () => {
            setQuery('')
          },
          componentsProps: {
            inputBase: {
              inputProps: { 'data-testid': 'contacts-search' }
            }
          }
        }}
      />
      <PaneSnackbar
        open={notice !== null}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        // An error, or a notice with a button, stays until closed (WCAG 2.2.1)
        autoHideDuration={
          notice?.severity === 'error' || notice?.contactId ? null : 6000
        }
        onClose={() => {
          setNotice(null)
        }}
      >
        <Alert
          severity={notice?.severity ?? 'success'}
          role="status"
          action={
            notice?.contactId && app.contacts.removeContact ? (
              <Button
                color="inherit"
                size="small"
                data-testid="contacts-delete-unknown"
                disabled={remove.isPending}
                onClick={() => {
                  if (notice.contactId) remove.mutate(notice.contactId)
                }}
              >
                {t('contacts.deleteContact')}
              </Button>
            ) : undefined
          }
          onClose={() => {
            setNotice(null)
          }}
        >
          {notice?.text}
        </Alert>
      </PaneSnackbar>
      <Stack grow scroll>
        {/* The count of a search, said when it changes (WCAG 4.1.3) */}
        <LiveStatus
          text={
            query.trim() === '' ||
            (isPending && app.contacts.fetchAddressBook) ||
            (isSearching && shown.length === 0)
              ? ''
              : shown.length === 0
                ? t('contacts.noMatch')
                : t('contacts.found', { smart_count: shown.length })
          }
        />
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
        {(isPending && app.contacts.fetchAddressBook) ||
        (isSearching && shown.length === 0) ? null : shown.length === 0 &&
          !canInvite ? (
          <Stack padding={3} textAlign="center">
            <Typography variant="body2" color="text.secondary">
              {contacts.length === 0 && query.trim() === ''
                ? t('contacts.none')
                : t('contacts.noMatch')}
            </Typography>
          </Stack>
        ) : (
          <ListRows>
            {shown.map(contact => (
              <ContactRow
                key={contact.userId}
                data-testid="contact"
                contact={contact}
                query={query}
                // The row being opened alone: a server that never answers
                // must not hold the whole list (D365)
                disabled={open.isPending && open.variables === contact}
                onClick={() => {
                  open.mutate(contact)
                }}
              />
            ))}
          </ListRows>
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
      {dialog === 'invite' ? (
        <InviteDialog
          onClose={() => {
            setDialog(null)
          }}
        />
      ) : null}
      {dialog === 'new' ? (
        <NewContactDialog
          onClose={() => {
            setDialog(null)
          }}
          onAdded={() => {
            setNotice({ severity: 'success', text: t('contacts.added') })
          }}
        />
      ) : null}
    </Stack>
  )
}

/** The Contacts tab: its list, and the empty centre. */
export function ContactsScreen(): ReactElement {
  const { t } = useI18n()
  return (
    <FramedShell
      labels={{
        start: t('frame.contacts'),
        main: t('frame.contacts'),
        end: t('regions.details')
      }}
      narrowPane="start"
      start={<ContactsList />}
      main={
        <CenteredState
          image="/images/no-chat-selected.svg"
          text={t('contacts.pick')}
        />
      }
    />
  )
}
