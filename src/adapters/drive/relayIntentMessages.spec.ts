/** @jest-environment jsdom */
import { relayIntentMessages } from './WorkplaceStack'

describe('relayIntentMessages', () => {
  it('passes the messages of the frame of the intent, posted to the overlay, on to the app, until stopped', () => {
    const overlay = document.createElement('iframe')
    document.body.append(overlay)
    const host = overlay.contentWindow
    if (!host) throw new Error('no window')
    const container = host.document.createElement('div')
    host.document.body.append(container)
    const intent = host.document.createElement('iframe')
    container.append(intent)
    const service = intent.contentWindow
    if (!service) throw new Error('no window')
    const heard: { type: unknown; origin: string; source: unknown }[] = []
    const listen = (event: MessageEvent<{ type: unknown }>): void => {
      heard.push({
        type: event.data.type,
        origin: event.origin,
        source: event.source
      })
    }
    window.addEventListener('message', listen)
    const post = (type: string, source: Window): void => {
      host.dispatchEvent(
        new MessageEvent('message', {
          data: { type },
          origin: 'https://drive.twake.app',
          source
        })
      )
    }

    const stop = relayIntentMessages(container)
    post('intent-i1:ready', service)
    // Another window of the overlay is not the intent
    post('intent-i1:done', host)
    stop()
    post('intent-i1:done', service)

    expect(heard).toEqual([
      {
        type: 'intent-i1:ready',
        origin: 'https://drive.twake.app',
        source: service
      }
    ])
    window.removeEventListener('message', listen)
    overlay.remove()
  })

  it('does nothing for a container in the window of the app', () => {
    const add = jest.spyOn(window, 'addEventListener')

    relayIntentMessages(document.createElement('div'))()

    expect(add).not.toHaveBeenCalled()
    add.mockRestore()
  })
})
