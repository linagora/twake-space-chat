/** The message of an id in the page, by the anchor of its bubble. */
function bubbleOf(messageId: string): HTMLElement | null {
  return document.getElementById(`message-${messageId}`)
}

/**
 * Puts the keyboard on a message, without scrolling the conversation: a
 * scroll to the bubble moved a reader off the bottom, under the composer.
 */
export function focusMessage(messageId: string): void {
  bubbleOf(messageId)?.focus({ preventScroll: true })
}

/**
 * The message after one in its list, else the one before: where the keyboard
 * goes once the message is deleted. Read before the deletion.
 */
export function neighbourOfMessage(messageId: string): HTMLElement | null {
  const bubble = bubbleOf(messageId)
  const list = bubble?.closest('[role="log"]')
  if (!bubble || !list) return null
  const messages = [...list.querySelectorAll<HTMLElement>('[data-message]')]
  const index = messages.indexOf(bubble)
  return messages[index + 1] ?? messages[index - 1] ?? null
}
