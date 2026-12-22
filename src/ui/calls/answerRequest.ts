const VALID_MS = 120_000

let request: { roomId: string; userId: string; until: number } | null = null

export function askToAnswer(roomId: string, userId: string): void {
  request = { roomId, userId, until: Date.now() + VALID_MS }
}

export function answerAsked(userId: string): string | null {
  return request?.userId === userId && Date.now() < request.until
    ? request.roomId
    : null
}

export function takeAnswerRequest(roomId: string, userId: string): boolean {
  if (answerAsked(userId) !== roomId) return false
  request = null
  return true
}

export function cancelAnswerRequest(): void {
  request = null
}
