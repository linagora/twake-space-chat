/** The longest ring (MSC4075): past it, a ring is another call. */
const VALID_MS = 120_000

// In memory, never in the address: a link anyone can send must not join a call
// with the microphone open. Only a click of the user sets it, for one account:
// another one signing in here may share the room.
let request: { roomId: string; userId: string; until: number } | null = null

/**
 * The user answered from outside this banner: the button of a notification, or
 * the ring of an account not on screen (D373). The banner of that account
 * answers once it knows the ring.
 */
export function askToAnswer(roomId: string, userId: string): void {
  request = { roomId, userId, until: Date.now() + VALID_MS }
}

export function answerAsked(userId: string): string | null {
  return request?.userId === userId && Date.now() < request.until
    ? request.roomId
    : null
}

/** True once, for the room asked for: the banner answers it. */
export function takeAnswerRequest(roomId: string, userId: string): boolean {
  if (answerAsked(userId) !== roomId) return false
  request = null
  return true
}

/** The ring it answered is over: the next one, even within the delay, is asked. */
export function cancelAnswerRequest(): void {
  request = null
}
