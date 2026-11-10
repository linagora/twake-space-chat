import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import { Forbidden, Icon } from '@linagora/twake-icons'

import { PanelAction } from '@/ds/PanelCard/PanelCard'

import { ConfirmDialog } from './ConfirmDialog'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { ignoredUsersQuery, refreshAccount } from './queries'
import { useI18n } from './useI18n'

/**
 * « Block user » (= ignore, D188) with its confirmation, red; « Unblock user »
 * once blocked. A row of the card of a person.
 */
export function BlockAction({
  userId,
  name,
  onFailed,
  'data-testid': testId
}: {
  userId: string
  name: string
  onFailed: (message: string) => void
  'data-testid': string
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const { data: ignoredUsers = [] } = useQuery(
    ignoredUsersQuery(app, accountKey)
  )
  const isIgnored = ignoredUsers.includes(userId)
  const [isAsking, setIsAsking] = useState(false)
  const ignore = useMutation({
    mutationFn: (next: boolean) =>
      app.members.ignorePerson(userId, next, 'pointer'),
    onSuccess: result => {
      if (result.ok) void refreshAccount(queryClient, accountKey)
      else {
        onFailed(
          t('chat.actionFailed', { reason: describeError(t, result.error) })
        )
      }
    }
  })
  return (
    <>
      <PanelAction
        data-testid={testId}
        icon={<Icon icon={Forbidden} />}
        label={isIgnored ? t('profile.unignore') : t('profile.ignore')}
        isDanger={!isIgnored}
        disabled={ignore.isPending}
        onClick={() => {
          if (isIgnored) ignore.mutate(false)
          else setIsAsking(true)
        }}
      />
      <ConfirmDialog
        data-testid="block-user-confirm"
        open={isAsking}
        title={t('profile.ignoreTitle', { name })}
        text={t('profile.ignoreText')}
        confirmLabel={t('profile.ignore')}
        onClose={() => {
          setIsAsking(false)
        }}
        onConfirm={() => {
          setIsAsking(false)
          ignore.mutate(true)
        }}
      />
    </>
  )
}
