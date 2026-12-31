import { lazy, Suspense, useEffect, useState, type ReactElement } from 'react'

import { expectsLastRooms } from '@/app/expectsLastRooms'
import { isTeamsTab } from '@/app/teamsTab'
import { SplashLoader } from '@/ds/SplashLoader/SplashLoader'

import { type LastRoomsOwner } from './LastRoomsList'
import type * as LastRoomsParts from './lastRoomsParts'
import { useI18n } from './useI18n'

type Screen = typeof LastRoomsParts

const loadScreen = (): Promise<Screen> => import('./lastRoomsParts')

// Without its chunk (a deployment, a cut line) the start goes on under a splash.
const LastRoomsScreen = lazy<Screen['LastRoomsScreen']>(() =>
  loadScreen().then(
    module => ({ default: module.LastRoomsScreen }),
    () => ({ default: ({ splash }) => splash })
  )
)

const showsRoomList = (path: string): boolean =>
  path === '/' || /^\/rooms\/[^/]+\/?$/.test(path)

export function StartingScreen({
  homeserverUrl,
  lastRoomsOf
}: {
  homeserverUrl: string
  lastRoomsOf: LastRoomsOwner | undefined
}): ReactElement {
  const { t } = useI18n()
  const label = t('login.starting', { url: homeserverUrl })
  // Read once: an address opened from the last list keeps it on screen.
  const [isExpected] = useState(
    () =>
      showsRoomList(window.location.pathname) &&
      !isTeamsTab() &&
      expectsLastRooms()
  )
  // Asked while the session is read, so that the rows do not wait for it.
  useEffect(() => {
    if (isExpected) loadScreen().catch(() => null)
  }, [isExpected])
  const splash = (
    <SplashLoader
      label={label}
      isLabelShown={isTeamsTab()}
      // Its chunk and its frames would take their time from the rows
      isStill={isExpected}
      data-testid="starting"
    />
  )
  if (!lastRoomsOf || !isExpected) return splash
  return (
    <Suspense fallback={splash}>
      <LastRoomsScreen
        key={lastRoomsOf.userId}
        owner={lastRoomsOf}
        label={label}
        splash={splash}
      />
    </Suspense>
  )
}
