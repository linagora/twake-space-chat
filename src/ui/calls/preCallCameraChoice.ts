const STORAGE_KEY = 'twake-chat:pre-call-camera'

export function readCameraChoice(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off'
  } catch {
    return true
  }
}

export function keepCameraChoice(isOn: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, isOn ? 'on' : 'off')
  } catch {
    // ponytail: no storage: the choice lasts as long as the screen
  }
}
