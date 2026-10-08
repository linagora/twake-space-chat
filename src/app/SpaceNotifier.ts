import { type Notifier } from '@/application/ports/Notifier'

import { getTwakeSpace } from './twakeSpace'

/**
 * The notifications of the system inside Twake Space (D114): the browser
 * refuses them to a frame of another origin, so Twake Space shows them for
 * the app. Off Twake Space, and for all the rest (the ring, the choices of
 * the device), the notifier of the browser.
 */
export class SpaceNotifier implements Notifier {
  readonly #browser: Notifier

  constructor(browser: Notifier) {
    this.#browser = browser
  }

  fetchPermission: Notifier['fetchPermission'] = () =>
    this.#browser.fetchPermission()
  savePermissionRequest: Notifier['savePermissionRequest'] = () =>
    this.#browser.savePermissionRequest()
  // In the frame, Twake Space shows the notifications with its own
  // permission: the switch of this device, turned off when the browser
  // refused it Chat's, does not hold them back
  fetchPreferences: Notifier['fetchPreferences'] = () => {
    const preferences = this.#browser.fetchPreferences()
    return getTwakeSpace() === null
      ? preferences
      : { ...preferences, browser: true }
  }
  savePreferences: Notifier['savePreferences'] = preferences => {
    this.#browser.savePreferences(preferences)
  }
  subscribeToOpen: Notifier['subscribeToOpen'] = listener =>
    this.#browser.subscribeToOpen(listener)
  playSound: Notifier['playSound'] = () => {
    this.#browser.playSound()
  }
  startRing: Notifier['startRing'] = () => this.#browser.startRing()

  show: Notifier['show'] = notice => {
    const space = getTwakeSpace()
    if (space === null) {
      this.#browser.show(notice)
      return
    }
    postToSpace({
      type: 'twake-embed:notification',
      tag: notice.tag,
      title: notice.title,
      body: notice.body,
      // The space it is about: one frame of Chat serves every space
      ...(notice.spaceId === undefined ? {} : { resourceId: notice.spaceId })
    })
  }

  close: Notifier['close'] = tag => {
    if (getTwakeSpace() === null) {
      this.#browser.close(tag)
      return
    }
    postToSpace({ type: 'twake-embed:notification-close', tag })
  }
}

/**
 * ponytail: the messages of `notify` and `closeNotification` in the next
 * `@linagora/twake-embed` (linagora/twake-libs#21), posted by hand until
 * Chat moves to that release. Nothing before Twake Space greeted the frame.
 */
function postToSpace(message: Record<string, string>): void {
  const origin = getTwakeSpace()?.hostOrigin()
  if (origin) window.parent.postMessage(message, origin)
}
