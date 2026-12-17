import { readWindow } from './callWindowStorage'

export interface DocumentPictureInPicture {
  readonly window: Window | null
  requestWindow: (options?: {
    width?: number
    height?: number
  }) => Promise<Window>
}

export const pictureInPicture = (): DocumentPictureInPicture | null =>
  'documentPictureInPicture' in window
    ? (window.documentPictureInPicture as DocumentPictureInPicture)
    : null

export type PopOutInput = 'pointer' | 'auto'

let opener: ((input: PopOutInput) => void) | null = null

export function popOutCall(input: PopOutInput): void {
  opener?.(input)
}

export function setPopOutOpener(
  next: ((input: PopOutInput) => void) | null
): void {
  opener = next
}

export const canPopOutCall = (): boolean => pictureInPicture() !== null

let pending: Promise<Window | null> | null = null

export function requestCallWindow(): void {
  const pip = pictureInPicture()
  if (!pip) return
  dropCallWindow()
  const { width, height } = readWindow()
  pending = pip.requestWindow({ width, height }).catch(() => null)
}

export function takeCallWindow(): Promise<Window | null> | null {
  const taken = pending
  pending = null
  return taken
}

export function dropCallWindow(): void {
  void takeCallWindow()?.then(opened => opened?.close())
}
