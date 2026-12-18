export const START_MARKS = {
  accountsStarted: 'twake-chat:accounts-started',
  sessionReady: 'twake-chat:session-ready',
  roomList: 'twake-chat:room-list'
} as const

type StartMark = (typeof START_MARKS)[keyof typeof START_MARKS]

export function markOnce(name: StartMark): void {
  if (performance.getEntriesByName(name).length === 0) performance.mark(name)
}

export function startMarkTime(name: StartMark): number | undefined {
  return performance.getEntriesByName(name)[0]?.startTime
}
