import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import { Hand, Icon, PersonAdd } from '@linagora/twake-icons'
import { Button, Snackbar, Typography } from '@linagora/twake-mui'

import { MAX_NAME_LENGTH } from '@/domain/text'
import { Banner } from '@/ds/Banner/Banner'
import { Stack } from '@/ds/Stack/Stack'

import { ConfirmDialog } from './ConfirmDialog'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { addressBookQuery, refreshAccount } from './queries'
import { useI18n } from './useI18n'

/**
 * Under the header of a direct message with someone who is not in the
 * contacts of the user (ToM): a press adds them (D186).
 */
export function AddContactBanner({
  userId,
  name
}: {
  userId: string
  name: string
}): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const { data: addressBook, isSuccess } = useQuery(
    addressBookQuery(app, accountKey)
  )
  const [problem, setProblem] = useState<string | null>(null)
  const [isClosed, setIsClosed] = useState(false)
  const [isAdded, setIsAdded] = useState(false)
  const add = useMutation({
    mutationFn: () =>
      // Their Matrix name may be longer than a name typed here (D351)
      app.contacts.addContact?.(
        { userId, displayName: name.trim().slice(0, MAX_NAME_LENGTH) },
        'pointer'
      ) ?? Promise.resolve(null),
    onSuccess: result => {
      if (result?.ok === false) {
        setProblem(
          t('chat.actionFailed', { reason: describeError(t, result.error) })
        )
      } else {
        if (result) setIsAdded(true)
        void queryClient.invalidateQueries({
          queryKey: addressBookQuery(app, accountKey).queryKey
        })
      }
    }
  })
  // Only once the address book is known: no banner flashing for a contact
  if (
    isClosed ||
    app.contacts.addContact === null ||
    !isSuccess ||
    addressBook.some(contact => contact.userId === userId && contact.contactId)
  ) {
    // The banner goes once the person is in the book: a toast says so
    return (
      <Snackbar
        open={isAdded}
        autoHideDuration={4000}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        message={t('profile.contactAdded', { name })}
        data-testid="contact-added"
        onClose={() => {
          setIsAdded(false)
        }}
      />
    )
  }
  return (
    <Banner
      closeLabel={t('common.close')}
      onClose={() => {
        setIsClosed(true)
      }}
      data-testid="add-contact-banner"
    >
      <Button
        size="small"
        startIcon={<Icon icon={PersonAdd} />}
        data-testid="add-contact"
        disabled={add.isPending}
        onClick={() => {
          setProblem(null)
          add.mutate()
        }}
      >
        {t('header.addToContacts', { name })}
      </Button>
      {problem ? (
        <Typography variant="caption" role="alert" component="p">
          {problem}
        </Typography>
      ) : null}
    </Banner>
  )
}

/** In place of the composer: the other person is blocked (D186). */
export function UnblockBar({
  userId,
  name
}: {
  userId: string
  name: string
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const [isAsking, setIsAsking] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  return (
    <Stack align="center" paddingX={3} paddingY={1.5} data-testid="unblock-bar">
      <Button
        variant="contained"
        startIcon={<Icon icon={Hand} />}
        data-testid="unblock-user"
        onClick={() => {
          setIsAsking(true)
        }}
      >
        {t('header.unblockUser')}
      </Button>
      {problem ? (
        <Typography variant="caption" role="alert" color="error">
          {problem}
        </Typography>
      ) : null}
      <ConfirmDialog
        open={isAsking}
        title={t('header.unblockTitle', { name })}
        text={t('header.unblockText')}
        confirmLabel={t('header.unblock')}
        confirmColor="primary"
        onClose={() => {
          setIsAsking(false)
        }}
        onConfirm={() => {
          void app.members
            .ignorePerson(userId, false, 'pointer')
            .then(result => {
              if (result.ok) void refreshAccount(queryClient, accountKey)
              else {
                setProblem(
                  t('chat.actionFailed', {
                    reason: describeError(t, result.error)
                  })
                )
              }
              return result
            })
        }}
      />
    </Stack>
  )
}

/**
 * In place of the composer: the other person left the direct message, as
 * Synapse makes a deactivated account do (D186).
 */
export function UnavailableNotice(): ReactElement {
  const { t } = useI18n()
  return (
    <Stack
      align="center"
      paddingX={3}
      paddingY={2}
      data-testid="user-unavailable"
    >
      <Typography variant="subtitle2">{t('header.unavailable')}</Typography>
      <Typography variant="body2" color="text.secondary">
        {t('header.disabled')}
      </Typography>
    </Stack>
  )
}
