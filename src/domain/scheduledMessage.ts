import { type Mention } from './mention'

export interface ScheduledMessage {
  id: string
  roomId: string
  text: string
  sendAt: number
  replyToId: string | null
  mentions: readonly Mention[]
}
