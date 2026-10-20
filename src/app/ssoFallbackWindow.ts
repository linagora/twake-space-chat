import { POPUP_FEATURES } from './embedSignIn'

const NAME = 'twake-chat-reauth'

// Opened by the click, before the waits of the action
let reserved: Window | null = null

/**
 * Opens the popup of the SSO from the click of an action that may ask who
 * the user is: the browser allows a popup only for a few seconds after a
 * click, and the action (a reset of the identity) may wait longer before
 * the server asks. Gives back what closes it if the server never asked.
 */
export function reserveSsoFallbackWindow(): () => void {
  const popup = window.open('', NAME, POPUP_FEATURES)
  reserved = popup
  return () => {
    if (reserved === popup) {
      popup?.close()
      reserved = null
    }
  }
}

/**
 * Opens the SSO fallback page of Synapse in a popup and waits for it: the
 * page posts « authDone » to its opener once the user signed in again
 * (spec: fallback auth), or once it closed. Must run from a click, or in
 * the popup reserved by one, or the browser blocks it.
 */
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
    if (!popup) {
      reject(new Error('popup_blocked'))
      return
    }
    const origin = new URL(url).origin
    const finish = (error: Error | null): void => {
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
    // Closed: the user gave up, or signed in on a page that lost its opener
    // on the way (a portal that cuts it): the request replayed tells which
    const watch = window.setInterval(() => {
      if (popup.closed) finish(null)
    }, 500)
  })
}
