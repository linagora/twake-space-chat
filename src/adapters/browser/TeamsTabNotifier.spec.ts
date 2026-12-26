/** @jest-environment jsdom */
import { TeamsTabNotifier } from './TeamsTabNotifier'

describe('TeamsTabNotifier', () => {
  it('neither asks for the permission of the browser nor uses the one it has', async () => {
    const NotificationMock = Object.assign(jest.fn(), {
      permission: 'granted',
      requestPermission: jest.fn()
    })
    Object.assign(window, { Notification: NotificationMock })
    const notifier = new TeamsTabNotifier(localStorage)

    expect(notifier.fetchPermission()).toBe('unsupported')
    expect(await notifier.savePermissionRequest()).toBe('unsupported')
    notifier.show({ title: 'Bob', body: 'hi', tag: 't', roomId: '!r:hs.test' })

    expect(NotificationMock.requestPermission).not.toHaveBeenCalled()
    expect(NotificationMock).not.toHaveBeenCalled()
  })
})
