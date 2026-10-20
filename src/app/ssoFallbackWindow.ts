import { POPUP_FEATURES } from './embedSignIn'

/**
 * Opens the SSO fallback page of Synapse in a popup and waits for it: the
 * page posts « authDone » to its opener once the user signed in again
 * (spec: fallback auth), or once it closed. Must run from a click, or the
 * browser blocks it.
 */
export function openSsoFallbackWindow(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const popup = window.open(url, 'twake-chat-reauth', POPUP_FEATURES)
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
