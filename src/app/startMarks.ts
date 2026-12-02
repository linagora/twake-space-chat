/**
 * The marks of the start of the page (User Timing), in the order they are
 * set. They split the time to the room list (`room_list`) in three.
 */
export const START_MARKS = {
  /** The accounts have started; the wait for the Twake SSO begins (D511). */
  accountsStarted: 'twake-chat:accounts-started',
  /** The wait is over and the page stays. */
  sessionReady: 'twake-chat:session-ready',
  /** The room list first shows rooms. */
  roomList: 'twake-chat:room-list'
} as const

type StartMark = (typeof START_MARKS)[keyof typeof START_MARKS]

/**
 * Sets a mark the first time only in this page: an effect or a start that
 * runs again (another account, another screen) leaves the first time.
 *
 * Used by: startAccounts of session.tsx, RoomList.
 */
export function markOnce(name: StartMark): void {
  if (performance.getEntriesByName(name).length === 0) performance.mark(name)
}

/**
 * When a mark was set, in ms from the start of the navigation; undefined
 * while it is not.
 *
 * Used by: usePerformanceReport.
 */
export function startMarkTime(name: StartMark): number | undefined {
  return performance.getEntriesByName(name)[0]?.startTime
}
