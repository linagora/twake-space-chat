import { type Notifier } from '@/application/ports/Notifier'

import { getTwakeSpace } from './twakeSpace'

export class SpaceNotifier implements Notifier {
  readonly #browser: Notifier

  constructor(browser: Notifier) {
    this.#browser = browser
  }

  fetchPermission: Notifier['fetchPermission'] = () =>
    this.#browser.fetchPermission()
  savePermissionRequest: Notifier['savePermissionRequest'] = () =>
    this.#browser.savePermissionRequest()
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
    space.notify({
      tag: notice.tag,
      title: notice.title,
      body: notice.body,
      ...(notice.spaceId === undefined ? {} : { resourceId: notice.spaceId })
    })
  }

  close: Notifier['close'] = tag => {
    const space = getTwakeSpace()
    if (space === null) {
      this.#browser.close(tag)
      return
    }
    space.closeNotification(tag)
  }
}
