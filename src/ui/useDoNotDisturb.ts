import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { useChatApp } from './chatAppContext'
import { chatKeys, doNotDisturbQuery } from './queries'
import { showActionFailed } from './toasts'
import { useI18n } from './useI18n'

/**
 * « Do not disturb » of the account: whether its master push rule
 * `.m.rule.master` is on (D652). The rule is the only truth: nothing on the
 * device keeps a copy, so the answer is the same after a reload, in every tab
 * and on every device.
 *
 * How it works: a TanStack query reads the rule once (`doNotDisturbQuery`),
 * then an Effect subscribes to the rule through the app and writes each new
 * value into that query, so a change made by another client shows at once.
 * Every screen that reads it subscribes on its own: the specs, and the
 * background accounts, render them without `LiveUpdates`.
 *
 * Used by: DoNotDisturbToggle, StatusDialog, IncomingCallBanner (and its
 * `useIsRinging`).
 *
 * @returns `undefined` while the first read is pending; a failed read counts
 *   as off, so that a call still rings.
 */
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

/**
 * Turns « Do not disturb » on or off: saves the master rule, then shows the
 * new value at once (the subscription may come later). A refusal says so in
 * an error toast and changes nothing.
 *
 * Used by: DoNotDisturbToggle, StatusDialog.
 *
 * @returns whether the server took the rule.
 */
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
