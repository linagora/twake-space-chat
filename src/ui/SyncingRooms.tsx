import { useEffect, useState, type ReactElement } from 'react'

import { ListSkeleton } from '@linagora/twake-mui'

import { drawnRooms } from './drawnRooms'

// The sync is told before the rows are read: the list would blink between. Past
// this wait an account without a room any more is shown empty.
const ROWS_WAIT_MS = 2_000

/** What stands in for the rows until the first sync is read. */
export function SyncingRooms({
  isSyncing,
  userId,
  view,
  hasRooms,
  selectedId
}: {
  isSyncing: boolean
  userId: string
  view: string
  hasRooms: boolean
  selectedId: string | null
}): ReactElement | null {
  const [drawn] = useState(() =>
    drawnRooms.current?.userId === userId ? drawnRooms.current : null
  )
  const [isLate, setIsLate] = useState(false)
  useEffect(() => {
    if (isSyncing) return
    const timer = setTimeout(() => {
      setIsLate(true)
    }, ROWS_WAIT_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [isSyncing])
  if (!hasRooms && drawn?.view === view && (isSyncing || !isLate)) {
    return <drawn.Rows drawn={drawn} selectedId={selectedId} />
  }
  return isSyncing ? (
    <div data-testid="room-list-skeleton" aria-hidden>
      <ListSkeleton count={8} hasSecondary />
    </div>
  ) : null
}
