import { type OpenQuestion } from '@/domain/assistantQuestion'

export interface AskedQuestion extends OpenQuestion {
  roomId: string
}

export interface AssistantQuestions {
  subscribeQuestions(
    roomId: string,
    askerIds: readonly string[],
    listener: (question: AskedQuestion | null) => void
  ): () => void
}
