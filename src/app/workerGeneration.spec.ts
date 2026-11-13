import {
  bumpWorkerGeneration,
  readWorkerGeneration,
  workerNameOf
} from './workerGeneration'

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(initial))
  return {
    get length() {
      return data.size
    },
    clear: () => {
      data.clear()
    },
    getItem: key => data.get(key) ?? null,
    key: index => [...data.keys()][index] ?? null,
    removeItem: key => {
      data.delete(key)
    },
    setItem: (key, value) => {
      data.set(key, value)
    }
  }
}

describe('the name of the shared worker', () => {
  it('keeps the historical name for the first generation', () => {
    expect(workerNameOf(0)).toBe('twake-chat')
  })

  it('names a later generation apart, so the browser starts a fresh worker', () => {
    expect(workerNameOf(1)).toBe('twake-chat-1')
    expect(workerNameOf(7)).toBe('twake-chat-7')
  })
})

describe('the generation of the worker, kept in localStorage', () => {
  it('starts at 0 where nothing was ever bumped', () => {
    expect(readWorkerGeneration(memoryStorage())).toBe(0)
  })

  it('goes up by one at each bump, and every tab reads the new one', () => {
    const storage = memoryStorage()
    expect(bumpWorkerGeneration(storage)).toBe(1)
    expect(bumpWorkerGeneration(storage)).toBe(2)
    expect(readWorkerGeneration(storage)).toBe(2)
    expect(storage.getItem('twake-chat-worker-generation')).toBe('2')
  })

  it.each(['abc', '-3', '1.5', ''])(
    'reads %p as the first generation',
    garbage => {
      const storage = memoryStorage({
        'twake-chat-worker-generation': garbage
      })
      expect(readWorkerGeneration(storage)).toBe(0)
    }
  )

  it('still answers where the storage refuses (private mode)', () => {
    const denied = (): never => {
      throw new Error('denied')
    }
    const refusing = Object.assign(memoryStorage(), {
      getItem: denied,
      setItem: denied
    })
    expect(readWorkerGeneration(refusing)).toBe(0)
    expect(() => bumpWorkerGeneration(refusing)).not.toThrow()
  })
})
