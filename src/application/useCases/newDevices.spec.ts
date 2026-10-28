import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type Device } from '@/domain/encryption'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'

import {
  makeAnswerNewDevices,
  makeWatchNewDevices,
  type SeenDevices
} from './newDevices'

const device = (id: string, isCurrent = false): Device => ({
  id,
  name: id,
  lastSeenAt: 1,
  isCurrent,
  isVerified: true,
  hasEncryption: true,
  isBlocked: false
})

function memoryStore(initial: string[] | null = null): SeenDevices & {
  ids: readonly string[] | null
} {
  const store = {
    ids: initial as readonly string[] | null,
    read: () => store.ids,
    write: (ids: readonly string[]) => {
      store.ids = ids
    }
  }
  return store
}

const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve))

describe('newDevices', () => {
  it('only notes the devices on the first run, this one too', async () => {
    const encryption = new InMemoryEncryption({ validKey: 'k' })
    encryption.devices = [device('ME', true), device('OLD')]
    const store = memoryStore()
    const seen: (readonly Device[])[] = []

    makeWatchNewDevices({ encryption })('@a:x', store, d => seen.push(d))
    await flush()

    expect(store.ids).toEqual(['ME', 'OLD'])
    expect(seen).toEqual([])
  })

  it('never announces the former device of this browser after it moved to a new one', async () => {
    const encryption = new InMemoryEncryption({ validKey: 'k' })
    encryption.devices = [device('ME', true), device('OLD')]
    const store = memoryStore(['OLD'])
    const seen: (readonly Device[])[] = []
    const stop = makeWatchNewDevices({ encryption })('@a:x', store, d =>
      seen.push(d)
    )
    await flush()
    expect(store.ids).toEqual(['OLD', 'ME'])

    // The app signed this browser in again as a new device (D282)
    encryption.devices = [device('ME'), device('OLD'), device('ME2', true)]
    encryption.changeIdentity('@a:x')
    await flush()
    expect(seen.at(-1)).toEqual([])
    stop()
  })

  it('announces a device that appears, until it is answered', async () => {
    const encryption = new InMemoryEncryption({ validKey: 'k' })
    encryption.devices = [device('ME', true), device('OLD')]
    const store = memoryStore(['OLD'])
    const seen: (readonly Device[])[] = []
    const stop = makeWatchNewDevices({ encryption })('@a:x', store, d =>
      seen.push(d)
    )
    await flush()
    expect(seen.at(-1)).toEqual([])

    encryption.devices = [...encryption.devices, device('NEW')]
    encryption.changeIdentity('@a:x')
    await flush()
    expect(seen.at(-1)?.map(d => d.id)).toEqual(['NEW'])

    const analytics = new InMemoryAnalytics()
    makeAnswerNewDevices({ analytics })(
      store,
      seen.at(-1) ?? [],
      true,
      'pointer'
    )
    expect(store.ids).toEqual(['OLD', 'ME', 'NEW'])
    expect(analytics.events).toContainEqual({
      name: 'new_device_answered',
      wasMe: true,
      input: 'pointer'
    })

    encryption.changeIdentity('@a:x')
    await flush()
    expect(seen.at(-1)).toEqual([])
    stop()
  })

  it('does not note a device the user does not know', () => {
    const store = memoryStore(['OLD'])
    makeAnswerNewDevices({ analytics: new InMemoryAnalytics() })(
      store,
      [device('NEW')],
      false,
      'pointer'
    )
    expect(store.ids).toEqual(['OLD'])
  })
})
