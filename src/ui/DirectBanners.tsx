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

function useAddContact(userId: string, name: string): () => void {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const add = useMutation({
    mutationFn: () =>
      app.contacts.addContact?.(
        { userId, displayName: name.trim().slice(0, MAX_NAME_LENGTH) },
        'pointer'
      ) ?? Promise.resolve(null),
    onSuccess: result => {
      if (result?.ok === false) {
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

export function useAddContactMenuItem({
  isOn,
  userId,
  name
}: {
  isOn: boolean
  userId: string
  name: string
}): { label: string; onClick: () => void } | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const book = useQuery({ ...addressBookQuery(app, accountKey), enabled: isOn })
  const addNow = useAddContact(userId, name)
  const isOffered =
    isOn &&
    app.contacts.addContact !== null &&
    book.isSuccess &&
    !book.data.some(contact => contact.userId === userId && contact.contactId)
  return isOffered ? { label: t('header.addContact'), onClick: addNow } : null
}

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
