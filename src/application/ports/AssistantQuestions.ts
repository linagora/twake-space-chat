import { type OpenQuestion } from '@/domain/assistantQuestion'

/** The open question of the assistant room, with the room it is in. */
export interface AskedQuestion extends OpenQuestion {
  roomId: string
}

/**
 * The yes/no question the assistant asks in its room, read where the Matrix
 * client runs (the shared worker, D19): every tab sees the same one.
 */
export interface AssistantQuestions {
  /**
   * Calls the listener with the open question of the room (the newest one of
   * `askerIds`, as `findOpenQuestion` says) and with null when none is open.
   * Returns the function that stops.
   */
  subscribeQuestions(
    roomId: string,
    askerIds: readonly string[],
    listener: (question: AskedQuestion | null) => void
  ): () => void
}
