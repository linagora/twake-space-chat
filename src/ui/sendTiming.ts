import { useEffect } from 'react'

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
  // An own bubble drawn sent before this message showed is an older one
  if (submittedAt === null || !isShown) return
  performance.measure(SEND_SENT_MEASURE, { start: submittedAt })
  submittedAt = null
}

/** Marks the bubble of an own message: on screen, then sent by the server. */
export function useSendTiming(message: Message): void {
  const { isOwn, sendStatus } = message
  useEffect(() => {
    // The bubble is drawn anew once sent, under the id of the server
    if (isOwn && sendStatus === 'sending') markSendShown()
    if (isOwn && sendStatus === 'sent') markSendSent()
  }, [isOwn, sendStatus])
}
