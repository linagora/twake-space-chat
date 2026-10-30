import {
  StorageContactNamesCache,
  clearContactNamesCache
} from './StorageContactNamesCache'

function makeStorage(): Storage {
  const data = new Map<string, string>()
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: key => void data.delete(key)
  } as Storage
}

describe('StorageContactNamesCache', () => {
  it('reads back what it wrote, per account', () => {
    const storage = makeStorage()
    new StorageContactNamesCache(storage, 'alice').write(
      new Map([['@b:x', 'Bob']])
    )
    expect(new StorageContactNamesCache(storage, 'alice').read()).toEqual(
      new Map([['@b:x', 'Bob']])
    )
    expect(new StorageContactNamesCache(storage, 'carol').read()).toBeNull()
  })

  it('ignores damaged content and forgets at sign-out', () => {
    const storage = makeStorage()
    storage.setItem('twake-chat.contact-names:alice', '{nope')
    const cache = new StorageContactNamesCache(storage, 'alice')
    expect(cache.read()).toBeNull()
    cache.write(new Map([['@b:x', 'Bob']]))
    clearContactNamesCache(storage, 'alice')
    expect(cache.read()).toBeNull()
  })
})
