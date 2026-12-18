function bubbleOf(messageId: string): HTMLElement | null {
  return document.getElementById(`message-${messageId}`)
}

export function focusMessage(messageId: string): void {
  bubbleOf(messageId)?.focus({ preventScroll: true })
}

export function neighbourOfMessage(messageId: string): HTMLElement | null {
  const bubble = bubbleOf(messageId)
  const list = bubble?.closest('[role="log"]')
  if (!bubble || !list) return null
  const messages = [...list.querySelectorAll<HTMLElement>('[data-message]')]
  const index = messages.indexOf(bubble)
  return messages[index + 1] ?? messages[index - 1] ?? null
}
