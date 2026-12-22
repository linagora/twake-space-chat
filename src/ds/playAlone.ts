let current: HTMLAudioElement | null = null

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
