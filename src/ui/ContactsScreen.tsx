import {
  useIsFetching,
  useMutation,
  useQuery,
  useQueryClient
} from '@tanstack/react-query'
import {
  useCallback,
  useDeferredValue,
  useState,
  type ReactElement
} from 'react'
import { useNavigate } from 'react-router'

import {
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
import { SidebarHeader } from '@/ds/SidebarHeader/SidebarHeader'
import { Stack } from '@/ds/Stack/Stack'
import { PersonAddOutlined, ShareOutlined } from '@/ds/icons'

import { FramedShell } from './AppFrame'
import { ContactRow } from './ContactRow'
import { useChatApp } from './chatAppContext'
import { InviteDialog, NewContactDialog, SectionsMenu } from './lazyPanels'
import { chatKeys, addressBookQuery, sentInvitationsQuery } from './queries'
import { dismissToasts, showToast } from './toasts'
import { contactSearchKey, useContactChoices } from './useContactChoices'
import { useI18n } from './useI18n'

const KIND = 'contacts'

function say(message: string, isError = false): void {
  showToast({ kind: KIND, message, isError })
}

export function ContactsList(): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [query, setQuery] = useState('')
  const [dialog, setDialog] = useState<'new' | 'invite' | null>(null)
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
      if (error.message === 'unknown_user') sayUnreached(contact, false)
      else if (error.message === 'server_unreachable')
        sayUnreached(contact, true)
      else say(t('contacts.openFailed'), true)
    }
  })
  const remove = useMutation({
    mutationFn: async (contactId: string) => {
      const result = await app.contacts.removeContact?.(contactId, 'pointer')
      if (result?.ok === false) throw new Error(result.error)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: addressBookQuery(app, accountKey).queryKey
      })
      void queryClient.invalidateQueries({
        queryKey: chatKeys.contactsAll(accountKey)
      })
    },
    onError: () => {
      say(t('contacts.openFailed'), true)
    }
  })
  const sayUnreached = (contact: Contact, isServerDown: boolean): void => {
    const { contactId } = contact
    const canRemove = contactId !== undefined && app.contacts.removeContact
    showToast({
      kind: KIND,
      message: isServerDown
        ? t('errors.server_unreachable')
        : t(canRemove ? 'contacts.unknownUser' : 'contacts.unknownAccount', {
            id: contact.userId
          }),
      isError: true,
      action: canRemove
        ? close => (
            <Button
              color="inherit"
              size="small"
              data-testid="contacts-delete-unknown"
              onClick={() => {
                close()
                remove.mutate(contactId)
              }}
            >
              {t('contacts.deleteContact')}
            </Button>
          )
        : undefined
    })
  }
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
      say(t('contacts.invited'))
      setQuery('')
      void queryClient.invalidateQueries({
        queryKey: chatKeys.sentInvitations(accountKey)
      })
    },
    onError: () => {
      say(t('contacts.inviteFailed'), true)
    }
  })

  const { mutate: openContact } = open
  const pick = useCallback(
    (contact: Contact) => {
      openContact(contact)
    },
    [openContact]
  )
  const needle = query
    .trim()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
  const deferredQuery = useDeferredValue(query)
  const shown = useContactChoices(deferredQuery)
  const isSearching =
    useIsFetching({
      queryKey: contactSearchKey(accountKey, deferredQuery.trim())
    }) > 0
  const canInvite =
    invitation !== null &&
    app.contacts.inviteContact !== null &&
    shown.length === 0

  return (
    <Stack grow data-testid="contacts">
      <SidebarHeader
        focusKey="contacts"
        navigation={<SectionsMenu />}
        title={t('frame.contacts')}
        actions={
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
            dismissToasts(KIND)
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
      <Stack grow scroll barOnScroll scrollbarGutter="stable both-edges">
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
          <ListRows hasAvatars>
            {shown.map(contact => (
              <ContactRow
                key={contact.userId}
                data-testid="contact"
                contact={contact}
                query={deferredQuery}
                disabled={open.isPending && open.variables === contact}
                onPick={pick}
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
            say(t('contacts.added'))
          }}
        />
      ) : null}
    </Stack>
  )
}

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
