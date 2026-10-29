import { useEffect, useRef } from 'react'

import { type Message } from '@/domain/message'

/**
 * The time a message sent from here takes, as two measures of the page
 * (DevTools, Performance, Timings): from the composer to its bubble on
 * screen, and to its bubble marked sent by the server.
 */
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
  if (submittedAt === null) return
  performance.measure(SEND_SENT_MEASURE, { start: submittedAt })
  submittedAt = null
}

/** Marks the bubble of an own message: on screen, then sent by the server. */
export function useSendTiming(message: Message): void {
  const wasSending = useRef(false)
  const { isOwn, sendStatus } = message
  useEffect(() => {
    if (!isOwn) return
    if (sendStatus === 'sending') {
      wasSending.current = true
      markSendShown()
    } else if (sendStatus === 'sent' && wasSending.current) {
      // Only the bubble seen pending: an older one drawn sent is not this one
      markSendSent()
    }
  }, [isOwn, sendStatus])
}
