/**
 * The last time the user declined a call, by room. Kept in the account data:
 * private, so that a group never learns who declined, and read on every device
 * (D577).
 */
export type DeclinedCalls = Readonly<Record<string, number>>

const MAX_DECLINED = 50

/** What the account data holds, whatever a client wrote there. */
export function readDeclinedCalls(content: unknown): DeclinedCalls {
  if (typeof content !== 'object' || content === null) return {}
  return Object.fromEntries(
    Object.entries(content).filter(([, at]) => typeof at === 'number')
  )
}

/** The list with the room at `at`; the oldest go first when it is full. */
export function withDeclinedCall(
  declined: DeclinedCalls,
  roomId: string,
  at: number
): DeclinedCalls {
  const others = Object.entries(declined)
    .filter(([key]) => key !== roomId)
    .sort(([, a], [, b]) => b - a)
    .slice(0, MAX_DECLINED - 1)
  return Object.fromEntries([...others, [roomId, at]])
}
