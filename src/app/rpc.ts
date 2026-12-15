/**
 * Calls between the tabs and the shared worker that holds the Matrix client
 * (DECISION.md D19): each side serves objects and calls those of the other,
 * by name, over one message port. Every method answers a promise, except the
 * `subscribe…` ones, which answer their unsubscribe at once as the ports do.
 * A function given as an argument (a listener, `onProgress`) is called back
 * through the port. An error keeps its name, message and cloneable fields.
 */

/** What a `MessagePort` and a worker's `self` have in common. */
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
  /** The object the other side serves under this name. */
  remote<Name extends keyof Remote & string>(target: Name): Remote[Name]
  /**
   * Unsubscribes what the other side subscribed, and fails the calls still
   * waiting for its answer: it went away.
   */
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

// The methods whose answer holds freshly downloaded bytes: handed over, not
// copied (a copy doubles the peak of a video). ponytail: by name; never add a
// method that keeps the bytes it answers.
const BYTE_METHODS = new Set(['fetchAttachmentContent', 'fetchMedia'])

/** The buffers of the typed arrays held by an answer, one level deep. */
function byteBuffers(value: unknown): Transferable[] {
  if (typeof value !== 'object' || value === null) return []
  return Object.values(value).flatMap(field =>
    field instanceof Uint8Array && field.buffer instanceof ArrayBuffer
      ? [field.buffer]
      : []
  )
}

// ponytail: told apart by name; a port method that answers its unsubscribe
// at once must be called subscribe…
function isSubscription(method: string): boolean {
  return method.startsWith('subscribe')
}

/** `Remote`: the objects the other side serves, by name. */
export function connectRpc<Remote>(
  port: RpcPort,
  /** The object this side serves under a name, looked up at each call. */
  served: (target: string) => object | undefined,
  /** A method this side serves threw: the caller gets the rejection anyway. */
  onServedError?: (error: unknown, target: string, method: string) => void
): Rpc<Remote> {
  let nextId = 1
  const pending = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (error: Error) => void }
  >()
  // The functions given to the other side, by id, and the calls they belong to
  const callbacks = new Map<number, (...args: unknown[]) => unknown>()
  const callbacksOfCall = new Map<number, number[]>()
  // What the other side subscribed here, by the id of its call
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
          // Not a promise: `await` and `Promise.resolve` look for `then`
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
      // The other side is gone: what waits for its answer would wait forever
      for (const waiting of pending.values()) {
        waiting.reject(new Error('rpc_disposed'))
      }
      pending.clear()
    }
  }
}

/** A call on the port of an account the worker does not run. */
export const ACCOUNT_NOT_RUNNING = 'account_not_running'

/**
 * The rpc target of a port of an account: the name of the port, a space,
 * the user id (a space is in no user id).
 */
export function accountTarget(service: string, userId: string): string {
  return `${service} ${userId}`
}
