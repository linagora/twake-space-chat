import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { useChatApp } from './chatAppContext'
import { chatKeys, doNotDisturbQuery } from './queries'
import { showActionFailed } from './toasts'
import { useI18n } from './useI18n'

export function useDoNotDisturb(): boolean | undefined {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const { data, isPending } = useQuery(doNotDisturbQuery(app, accountKey))
  useEffect(
    () =>
      app.notifications.subscribeDoNotDisturb(isOn => {
        queryClient.setQueryData(chatKeys.doNotDisturb(accountKey), isOn)
      }),
    [app, accountKey, queryClient]
  )
  return data ?? (isPending ? undefined : false)
}

export function useSaveDoNotDisturb(): (isOn: boolean) => Promise<boolean> {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  return async isOn => {
    const result = await app.notifications.saveDoNotDisturb(isOn, 'pointer')
    if (!result.ok) {
      showActionFailed(t, result.error)
      return false
    }
    queryClient.setQueryData(chatKeys.doNotDisturb(accountKey), isOn)
    return true
  }
}
