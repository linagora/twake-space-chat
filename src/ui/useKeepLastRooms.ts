import { useEffect, useEffectEvent } from 'react'

import {
  type DrawnList,
  type keepDrawnList as keepDrawnListOf
} from './describeLastRooms'
import { useI18n } from './useI18n'
import { whenIdle } from './whenIdle'

const SETTLED_MS = 5_000

type Keep = typeof keepDrawnListOf

/**
 * Keeps the list on screen for the next load: once when it has settled, then
 * when the page is hidden, never at a refresh of the list.
 */
export function useKeepLastRooms(
  userId: string,
  isReady: boolean,
  drawnList: () => DrawnList | null
): void {
  const { t } = useI18n()
  const keep = useEffectEvent((keepDrawnList: Keep) => {
    const drawn = drawnList()
    if (drawn) keepDrawnList(userId, drawn, t)
  })
  useEffect(() => {
    if (!isReady) return
    let isGone = false
    let callOff: (() => void) | undefined
    let keepDrawnList: Keep | null = null
    const keepNow = (): void => {
      if (keepDrawnList) keep(keepDrawnList)
    }
    const timer = setTimeout(() => {
      // Off the first page, which has no use for it. Ready before the page
      // hides, when nothing can be loaded any more.
      import('./lastRoomsParts')
        .then(module => {
          if (isGone) return null
          keepDrawnList = module.keepDrawnList
          callOff = whenIdle(keepNow)
          return null
        })
        .catch(() => null)
    }, SETTLED_MS)
    const onHide = (): void => {
      if (document.visibilityState === 'hidden') keepNow()
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      clearTimeout(timer)
      isGone = true
      callOff?.()
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [isReady, userId])
}
