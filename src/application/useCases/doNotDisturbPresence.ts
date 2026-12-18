import { type NotificationRules } from '@/application/ports/NotificationRules'
import { type Presence } from '@/application/ports/Presence'

export type WatchDoNotDisturbPresence = () => () => void

export function makeWatchDoNotDisturbPresence(deps: {
  notificationRules: Pick<
    NotificationRules,
    'fetchDoNotDisturb' | 'subscribeDoNotDisturb'
  >
  presence: Pick<Presence, 'syncDoNotDisturb'>
}): WatchDoNotDisturbPresence {
  return () => {
    let last = null as boolean | null
    let stopped = false
    const tell = (isOn: boolean): void => {
      if (stopped || isOn === last) return
      last = isOn
      void deps.presence.syncDoNotDisturb(isOn)
    }
    const unsubscribe = deps.notificationRules.subscribeDoNotDisturb(tell)
    void (async () => {
      try {
        const isOn = await deps.notificationRules.fetchDoNotDisturb()
        if (last === null) tell(isOn)
      } catch {
        // The rule cannot be read: nothing is told, a ring is never lost (D652)
      }
    })()
    return () => {
      stopped = true
      unsubscribe()
    }
  }
}
