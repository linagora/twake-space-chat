import { connectRpc, type RpcPort } from './rpc'

interface Counter {
  add(by: number): Promise<number>
  fail(): Promise<void>
  upload(onProgress: (done: number) => void): Promise<string>
  subscribe(listener: (value: number) => void): () => void
}

function portOf(port: MessagePort): RpcPort {
  port.start()
  return port
}

function makeCounter(): Counter & { emit(value: number): void } {
  let total = 0
  const listeners = new Set<(value: number) => void>()
  return {
    add: by => Promise.resolve((total += by)),
    fail: () =>
      Promise.reject(
        Object.assign(new Error('too large'), {
          name: 'MatrixError',
          errcode: 'M_TOO_LARGE',
          headers: new Headers()
        })
      ),
    upload: onProgress => {
      onProgress(50)
      onProgress(100)
      return Promise.resolve('mxc://done')
    },
    subscribe: listener => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    emit: value => {
      for (const listener of listeners) listener(value)
    }
  }
}

function settle(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 10))
}

describe('connectRpc', () => {
  let channel: MessageChannel
  let counter: ReturnType<typeof makeCounter>
  let remote: Counter
  let served: ReturnType<typeof connectRpc>

  beforeEach(() => {
    channel = new MessageChannel()
    counter = makeCounter()
    served = connectRpc(portOf(channel.port1), target =>
      target === 'counter' ? counter : undefined
    )
    remote = connectRpc<{ counter: Counter }>(
      portOf(channel.port2),
      () => undefined
    ).remote('counter')
  })

  afterEach(() => {
    channel.port1.close()
    channel.port2.close()
  })

  it('answers a call with what the served object answers', async () => {
    await remote.add(2)
    expect(await remote.add(3)).toBe(5)
  })

  it('keeps the name, message and cloneable fields of an error', async () => {
    const error = await remote.fail().catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(Error)
    expect(error).toMatchObject({
      name: 'MatrixError',
      message: 'too large',
      errcode: 'M_TOO_LARGE'
    })
    expect(error).not.toHaveProperty('headers')
  })

  it('calls back a function given as an argument', async () => {
    const progress: number[] = []
    expect(await remote.upload(done => progress.push(done))).toBe('mxc://done')
    expect(progress).toEqual([50, 100])
  })

  it('answers a subscription with its unsubscribe at once', async () => {
    const values: number[] = []
    const unsubscribe = remote.subscribe(value => values.push(value))
    await settle()
    counter.emit(1)
    await settle()
    unsubscribe()
    await settle()
    counter.emit(2)
    await settle()
    expect(values).toEqual([1])
  })

  it('unsubscribes what a side that went away subscribed', async () => {
    const values: number[] = []
    remote.subscribe(value => values.push(value))
    await settle()
    served.dispose()
    counter.emit(1)
    await settle()
    expect(values).toEqual([])
  })

  it('fails the call still waiting when the other side goes away', async () => {
    const lonely = new MessageChannel()
    const never = connectRpc<{ idle: { wait(): Promise<void> } }>(
      portOf(lonely.port1),
      () => undefined
    )
    const waiting = never.remote('idle').wait()

    never.dispose()

    try {
      await expect(waiting).rejects.toThrow('rpc_disposed')
    } finally {
      lonely.port1.close()
      lonely.port2.close()
    }
  })

  it('is no promise itself', async () => {
    expect(await Promise.resolve(remote)).toBe(remote)
  })
})

describe('connectRpc bytes', () => {
  it('hands over the buffer of a download instead of copying it', async () => {
    const data = new Uint8Array([1, 2, 3])
    const posted: { message: unknown; transfer?: Transferable[] }[] = []
    let deliver: (event: { data: unknown }) => void = () => undefined
    connectRpc(
      {
        postMessage: (message, transfer) => posted.push({ message, transfer }),
        addEventListener: (_type, listener) => {
          deliver = listener
        }
      },
      () => ({
        fetchAttachmentContent: () => Promise.resolve({ ok: true, data }),
        fetchOther: () => Promise.resolve({ ok: true, data })
      })
    )
    for (const [id, method] of [
      [1, 'fetchAttachmentContent'],
      [2, 'fetchOther']
    ] as const) {
      deliver({ data: { kind: 'call', id, target: 't', method, args: [] } })
    }
    await settle()
    expect(posted[0]?.transfer).toEqual([data.buffer])
    expect(posted[1]?.transfer).toBeUndefined()
  })
})
