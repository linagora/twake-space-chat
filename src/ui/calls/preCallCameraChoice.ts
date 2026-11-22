// Whether the camera was on at the previous meeting, kept by the browser:
// the screen before a call opens with its camera switch as it was left.

const STORAGE_KEY = 'twake-chat:pre-call-camera'

/**
 * Whether the screen before a call opens with the camera on: as the last
 * call joined from it left the switch, on the first time. Only `"off"` turns
 * it off: any other kept value means nothing was kept.
 * Used by: PreCallDialog.
 */
export function readCameraChoice(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off'
  } catch {
    // ponytail: no storage (a private window): the camera starts on
    return true
  }
}

/**
 * Keeps the camera switch for the next meeting. Used by: usePreCallJoin.
 */
export function keepCameraChoice(isOn: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, isOn ? 'on' : 'off')
  } catch {
    // ponytail: no storage: the choice lasts as long as the screen
  }
}
