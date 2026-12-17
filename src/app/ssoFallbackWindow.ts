import { POPUP_FEATURES } from './embedSignIn'

const NAME = 'twake-chat-reauth'

let reserved: Window | null = null
let inUse: Window | null = null

export function reserveSsoFallbackWindow(): () => void {
  if ((reserved && !reserved.closed) || (inUse && !inUse.closed)) {
    return () => undefined
  }
  const popup = window.open('', NAME, POPUP_FEATURES)
  reserved = popup
  return () => {
    if (popup && reserved === popup) {
      popup.close()
      reserved = null
    }
  }
}

export async function withSsoFallbackWindow<T>(
  action: () => Promise<T>
): Promise<T> {
  const release = reserveSsoFallbackWindow()
  try {
    return await action()
  } finally {
    release()
  }
}

export function openSsoFallbackWindow(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    let popup: Window | null
    if (reserved && !reserved.closed) {
      popup = reserved
      popup.location.href = url
    } else {
      popup = window.open(url, NAME, POPUP_FEATURES)
    }
    reserved = null
    inUse = popup
    if (!popup) {
      reject(new Error('popup_blocked'))
      return
    }
    const origin = new URL(url).origin
    const finish = (error: Error | null): void => {
      inUse = null
      window.removeEventListener('message', onMessage)
      window.clearInterval(watch)
      if (error) reject(error)
      else resolve()
    }
    const onMessage = (event: MessageEvent): void => {
      if (event.origin === origin && event.data === 'authDone') {
        popup.close()
        finish(null)
      }
    }
    window.addEventListener('message', onMessage)
    const watch = window.setInterval(() => {
      if (popup.closed) finish(null)
    }, 500)
  })
}
