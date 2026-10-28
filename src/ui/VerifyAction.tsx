import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, type ReactElement } from 'react'

import { Check, Icon } from '@linagora/twake-icons'

import { PanelAction } from '@/ds/PanelCard/PanelCard'

import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'

/**
 * « Verify » (compare emojis, D418) in the card of a person; « Verified »
 * once cross-signing says so. Nothing while this device cannot sign them.
 */
export function VerifyAction({
  userId,
  onFailed
}: {
  userId: string
  onFailed: (message: string) => void
}): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const { data: trust } = useQuery({
    queryKey: chatKeys.userTrust(accountKey, userId),
    queryFn: () => app.encryption.verification.fetchTrust(userId)
  })
  // The signature of the person lands after the dialog is done
  useEffect(
    () =>
      app.encryption.subscribeIdentityChange(userId, () => {
        void queryClient.invalidateQueries({
          queryKey: chatKeys.userTrust(accountKey, userId)
        })
      }),
    [app, accountKey, userId, queryClient]
  )
  if (trust === undefined || trust === 'unavailable') return null
  return (
    <PanelAction
      data-testid="profile-verify"
      icon={<Icon icon={Check} />}
      label={trust === 'verified' ? t('profile.verified') : t('profile.verify')}
      disabled={trust === 'verified'}
      onClick={() => {
        void app.encryption.verification
          .requestPerson(userId, 'pointer')
          .then(result => {
            if (!result.ok) {
              onFailed(
                t('chat.actionFailed', {
                  reason: describeError(t, result.error)
                })
              )
            }
            return result
          })
      }}
    />
  )
}
