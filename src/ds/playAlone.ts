// One sound at a time in the timeline, as in the Flutter client: playing
// one pauses the one playing before it.
let current: HTMLAudioElement | null = null

export function playAlone(element: HTMLAudioElement): void {
  if (current && current !== element) current.pause()
  current = element
  void element.play()
}
