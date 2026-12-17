export interface RpcPort {
  postMessage(message: unknown, transfer?: Transferable[]): void
  addEventListener(
    type: 'message',
    listener: (event: { data: unknown }) => void
  ): void
}

type Argument = { value: unknown } | { callback: number }

type RpcMessage =
  | {
      kind: 'call'
      id: number
      target: string
      method: string
      args: Argument[]
    }
  | { kind: 'result'; id: number; value: unknown }
  | { kind: 'error'; id: number; error: Record<string, unknown> }
  | { kind: 'callback'; callback: number; args: unknown[] }
  | { kind: 'release'; id: number }

export interface Rpc<Remote> {
  remote<Name extends keyof Remote & string>(target: Name): Remote[Name]
  dispose(): void
}

function serializeError(error: unknown): Record<string, unknown> {
  if (!(error instanceof Error)) return { message: String(error) }
  const fields: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(error)) {
    try {
      fields[key] = structuredClone(value)
    } catch {
      // ponytail: a field that cannot cross (headers, a client) is left out
    }
  }
  return { ...fields, name: error.name, message: error.message }
}

function deserializeError(fields: Record<string, unknown>): Error {
  const { message, ...rest } = fields
  return Object.assign(new Error(String(message)), rest)
}

const BYTE_METHODS = new Set(['fetchAttachmentContent', 'fetchMedia'])

function byteBuffers(value: unknown): Transferable[] {
  if (typeof value !== 'object' || value === null) return []
  return Object.values(value).flatMap(field =>
    field instanceof Uint8Array && field.buffer instanceof ArrayBuffer
      ? [field.buffer]
      : []
  )
}

function isSubscription(method: string): boolean {
  return method.startsWith('subscribe')
}

export function connectRpc<Remote>(
  port: RpcPort,
  served: (target: string) => object | undefined,
  onServedError?: (error: unknown, target: string, method: string) => void
): Rpc<Remote> {
  let nextId = 1
  const pending = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (error: Error) => void }
  >()
  const callbacks = new Map<number, (...args: unknown[]) => unknown>()
  const callbacksOfCall = new Map<number, number[]>()
  const unsubscribes = new Map<number, () => void>()
  const released = new Set<number>()

  const post = (message: RpcMessage, transfer?: Transferable[]): void => {
    if (transfer) port.postMessage(message, transfer)
    else port.postMessage(message)
  }

  const forgetCallbacks = (id: number): void => {
    for (const callback of callbacksOfCall.get(id) ?? []) {
      callbacks.delete(callback)
    }
    callbacksOfCall.delete(id)
  }

  const call = (target: string, method: string, args: unknown[]): number => {
    const id = nextId
    nextId += 1
    const encoded = args.map((arg): Argument => {
      if (typeof arg !== 'function') return { value: arg }
      const callback = nextId
      nextId += 1
      callbacks.set(callback, arg as (...args: unknown[]) => unknown)
      callbacksOfCall.set(id, [...(callbacksOfCall.get(id) ?? []), callback])
      return { callback }
    })
    post({ kind: 'call', id, target, method, args: encoded })
    return id
  }

  const answer = async (
    message: Extract<RpcMessage, { kind: 'call' }>
  ): Promise<void> => {
    try {
      const object = served(message.target) as
        Record<string, unknown> | undefined
      const method = object?.[message.method]
      if (typeof method !== 'function') {
        throw new Error(`rpc: no ${message.target}.${message.method}`)
      }
      const args = message.args.map(arg =>
        'callback' in arg
          ? (...callbackArgs: unknown[]): void => {
              post({
                kind: 'callback',
                callback: arg.callback,
                args: callbackArgs
              })
            }
          : arg.value
      )
      const value: unknown = await (
        method as (...args: unknown[]) => unknown
      ).apply(object, args)
      if (typeof value === 'function') {
        const unsubscribe = value as () => void
        if (released.delete(message.id)) unsubscribe()
        else unsubscribes.set(message.id, unsubscribe)
        return
      }
      post(
        { kind: 'result', id: message.id, value },
        BYTE_METHODS.has(message.method) ? byteBuffers(value) : undefined
      )
    } catch (error) {
      onServedError?.(error, message.target, message.method)
      post({ kind: 'error', id: message.id, error: serializeError(error) })
    }
  }

  port.addEventListener('message', event => {
    const message = event.data as RpcMessage
    switch (message.kind) {
      case 'call':
        void answer(message)
        return
      case 'result':
      case 'error': {
        const waiting = pending.get(message.id)
        pending.delete(message.id)
        forgetCallbacks(message.id)
        if (message.kind === 'result') waiting?.resolve(message.value)
        else waiting?.reject(deserializeError(message.error))
        return
      }
      case 'callback':
        callbacks.get(message.callback)?.(...message.args)
        return
      case 'release': {
        const unsubscribe = unsubscribes.get(message.id)
        unsubscribes.delete(message.id)
        if (unsubscribe) unsubscribe()
        // Released before the subscription answered
        else released.add(message.id)
      }
    }
  })

  return {
    remote: <Name extends keyof Remote & string>(target: Name): Remote[Name] =>
      new Proxy({} as Remote[Name] & object, {
        get: (_, method) => {
          if (typeof method !== 'string' || method === 'then') return undefined
          return (...args: unknown[]): unknown => {
            if (isSubscription(method)) {
              const id = call(target, method, args)
              return () => {
                forgetCallbacks(id)
                post({ kind: 'release', id })
              }
            }
            return new Promise((resolve, reject) => {
              pending.set(call(target, method, args), { resolve, reject })
            })
          }
        }
      }),
    dispose: () => {
      for (const unsubscribe of unsubscribes.values()) unsubscribe()
      unsubscribes.clear()
      for (const waiting of pending.values()) {
        waiting.reject(new Error('rpc_disposed'))
      }
      pending.clear()
    }
  }
}

export const ACCOUNT_NOT_RUNNING = 'account_not_running'

export function accountTarget(service: string, userId: string): string {
  return `${service} ${userId}`
}
