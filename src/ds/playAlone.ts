// One sound at a time in the timeline, as in the Flutter client: playing
// one pauses the one playing before it.
let current: HTMLAudioElement | null = null

/**
 * Plays `element`, pausing the one playing before. A browser that cannot play
 * the sound rejects `play()` (NotSupportedError, Sentry 407): the element is
 * paused (it may still say it plays) and `onFailed` tells the caller. An
 * AbortError is a pause that came before the sound started: nothing failed.
 */
export function playAlone(
  element: HTMLAudioElement,
  onFailed?: () => void
): void {
  if (current && current !== element) current.pause()
  current = element
  element.play().catch((error: unknown) => {
    if (error instanceof DOMException && error.name === 'AbortError') return
    element.pause()
    onFailed?.()
  })
}
