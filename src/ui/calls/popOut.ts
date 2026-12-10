import { readWindow } from './callWindowStorage'

// Document Picture-in-Picture (Chrome 116, not in the DOM types yet): one
// always-on-top window of the browser per page, with a document of its own
export interface DocumentPictureInPicture {
  readonly window: Window | null
  requestWindow: (options?: {
    width?: number
    height?: number
  }) => Promise<Window>
}

/** The API of the window, or null where the browser has none (Firefox, Safari). */
export const pictureInPicture = (): DocumentPictureInPicture | null =>
  'documentPictureInPicture' in window
    ? (window.documentPictureInPicture as DocumentPictureInPicture)
    : null

/** What opened the window: the tab switch (`auto`) or the menu (`pointer`). */
export type PopOutInput = 'pointer' | 'auto'

// The opener of the call on screen, set by PipCall while the call lasts: one
// call at a time, one PipCall in the frame. Kept apart from PipCall so that the
// menu of the window of the call reaches it without bringing the code of the
// window into the first page (PipCall is loaded only during a call)
let opener: ((input: PopOutInput) => void) | null = null

/**
 * Pops the call out of the tab into the window of the browser, at once: the
 * one way to open it, for the tab switch and for the menu of the window of the
 * call (Firefox 151 has no tab switch action). Nothing without a call, without
 * the API, or with the window already open.
 *
 * How it works: it calls the opener that the effect of PipCall registers
 * (`setPopOutOpener`), in the same task, so `requestWindow` still has the user
 * activation of the click.
 *
 * Used by: the media session handler of PipCall, CallInWindow (FloatingCall).
 */
export function popOutCall(input: PopOutInput): void {
  opener?.(input)
}

/** Registers (or, with null, removes) the opener of the call. Used by: PipCall. */
export function setPopOutOpener(
  next: ((input: PopOutInput) => void) | null
): void {
  opener = next
}

/** Whether the browser can open the call in a window of its own. Used by: FloatingCall. */
export const canPopOutCall = (): boolean => pictureInPicture() !== null

// The window asked at the click that joins a call, until PipCall takes it:
// one at a time, a promise because the browser answers later
let pending: Promise<Window | null> | null = null

/**
 * Asks the browser for the window of the call at once, for a call not up
 * yet (« Pop calls out into a window », D821): `requestWindow` needs the user
 * activation of the click, gone after the waits of a join. PipCall then fills
 * that window once the call is up (`takeCallWindow`), or the join closes it
 * when it fails (`dropCallWindow`). A refusal (no permission) leaves the call
 * in the page. Nothing without the API.
 *
 * Used by: useCallWindowAtClick (useJoinCall).
 */
export function requestCallWindow(): void {
  const pip = pictureInPicture()
  if (!pip) return
  // One asked at a time: one left by a join whose call never came up goes
  dropCallWindow()
  const { width, height } = readWindow()
  pending = pip.requestWindow({ width, height }).catch(() => null)
}

/** The window asked at the click, handed over once. Used by: PipCall. */
export function takeCallWindow(): Promise<Window | null> | null {
  const taken = pending
  pending = null
  return taken
}

/** Closes the window asked at the click: the join failed. Used by: useJoinCall, answerRing. */
export function dropCallWindow(): void {
  void takeCallWindow()?.then(opened => opened?.close())
}
