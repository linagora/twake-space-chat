import { useEffect } from 'react'

import { type Message } from '@/domain/message'

export const SEND_SHOWN_MEASURE = 'twake-chat:send-shown'
export const SEND_SENT_MEASURE = 'twake-chat:send-sent'

let submittedAt: number | null = null
let isShown = false

export function markSendSubmitted(): void {
  submittedAt = performance.now()
  isShown = false
}

export function markSendShown(): void {
  if (submittedAt === null || isShown) return
  isShown = true
  performance.measure(SEND_SHOWN_MEASURE, { start: submittedAt })
}

export function markSendSent(): void {
  if (submittedAt === null || !isShown) return
  performance.measure(SEND_SENT_MEASURE, { start: submittedAt })
  submittedAt = null
}

export function useSendTiming(message: Message): void {
  const { isOwn, sendStatus } = message
  useEffect(() => {
    if (isOwn && sendStatus === 'sending') markSendShown()
    if (isOwn && sendStatus === 'sent') markSendSent()
  }, [isOwn, sendStatus])
}
