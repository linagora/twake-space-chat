import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import { Hand, Icon } from '@linagora/twake-icons'
import { Button, Typography } from '@linagora/twake-mui'

import { MAX_NAME_LENGTH } from '@/domain/text'
import { Stack } from '@/ds/Stack/Stack'

import { ConfirmDialog } from './ConfirmDialog'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { addressBookQuery, refreshAccount } from './queries'
import { showActionFailed, showToast } from './toasts'
import { useI18n } from './useI18n'

/**
 * The press that adds the person to the address book of ToM, and what came
 * of it: a toast once done, an error toast, kept until closed, when it
 * failed (a menu item has no room for an error). A TanStack Query mutation;
 * the book is read again after a success.
 * Used by useAddContactMenuItem.
 */
function useAddContact(userId: string, name: string): () => void {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const add = useMutation({
    mutationFn: () =>
      // Their Matrix name may be longer than a name typed here (D351)
      app.contacts.addContact?.(
        { userId, displayName: name.trim().slice(0, MAX_NAME_LENGTH) },
        'pointer'
      ) ?? Promise.resolve(null),
    onSuccess: result => {
      if (result?.ok === false) {
        // A toast says it, until closed (WCAG 2.2.1)
        showActionFailed(t, result.error, 'add-contact-problem')
      } else {
        if (result)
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
  return () => {
    add.mutate()
  }
}

/**
 * « Add to contacts », an item of the « … » of the header of a direct
 * message with someone who is not in the contacts of the user (ToM), on a
 * phone only (D586); a larger screen has the row of their Contact info
 * (`ContactBookAction`). The toast that says it is done, or failed, goes to
 * the queue of toasts (`showToast`).
 * Used by useAddContact of ChatPaneTop, which ChatPane hands to
 * RoomHeaderMenu.
 */
export function useAddContactMenuItem({
  isOn,
  userId,
  name
}: {
  /** False but on a phone, in a direct message that offers it. */
  isOn: boolean
  userId: string
  name: string
}): { label: string; onClick: () => void } | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  // Read on a phone only: nothing else offers the person to the contacts
  const book = useQuery({ ...addressBookQuery(app, accountKey), enabled: isOn })
  const addNow = useAddContact(userId, name)
  // Offered once the book is read without them (no item flashing for a contact)
  const isOffered =
    isOn &&
    app.contacts.addContact !== null &&
    book.isSuccess &&
    !book.data.some(contact => contact.userId === userId && contact.contactId)
  return isOffered ? { label: t('header.addContact'), onClick: addNow } : null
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
        data-testid="unblock-user-confirm"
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
