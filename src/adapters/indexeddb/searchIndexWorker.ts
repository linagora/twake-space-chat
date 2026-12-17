import { type SearchIndex } from '@/application/ports/SearchIndex'
import { type IndexedMessage, type SearchFilter } from '@/domain/search'

type SearchIndexRequest =
  | { id: number; method: 'saveEntries'; entries: readonly IndexedMessage[] }
  | { id: number; method: 'deleteEntry'; messageId: string }
  | {
      id: number
      method: 'fetchMatches'
      roomId: string | null
      filter: SearchFilter
    }
  | { id: number; method: 'close' }

type SearchIndexCall = SearchIndexRequest extends infer R
  ? R extends SearchIndexRequest
    ? Omit<R, 'id'>
    : never
  : never

type SearchIndexAnswer =
  { id: number; result: unknown } | { id: number; error: string }

export interface SearchIndexInit {
  method: 'init'
  name: string
  key: Uint8Array
}

export interface MessagePortLike {
  postMessage(message: unknown): void
  addEventListener(
    type: 'message',
    listener: (event: { data: unknown }) => void
  ): void
}

export function serveSearchIndex(
  port: MessagePortLike,
  index: SearchIndex & { close?: () => Promise<void> }
): void {
  const answer = async (request: SearchIndexRequest): Promise<unknown> => {
    switch (request.method) {
      case 'saveEntries':
        return index.saveEntries(request.entries)
      case 'deleteEntry':
        return index.deleteEntry(request.messageId)
      case 'fetchMatches':
        return index.fetchMatches(request.roomId, request.filter)
      case 'close':
        return index.close?.()
    }
  }
  const reply = async (request: SearchIndexRequest): Promise<void> => {
    try {
      const result = await answer(request)
      port.postMessage({ id: request.id, result } satisfies SearchIndexAnswer)
    } catch (error) {
      port.postMessage({
        id: request.id,
        error: error instanceof Error ? error.message : String(error)
      } satisfies SearchIndexAnswer)
    }
  }
  port.addEventListener('message', event => {
    void reply(event.data as SearchIndexRequest)
  })
}

export class WorkerSearchIndex implements SearchIndex {
  readonly #port: MessagePortLike
  readonly #pending = new Map<
    number,
    { resolve: (result: unknown) => void; reject: (error: Error) => void }
  >()
  #nextId = 1

  constructor(port: MessagePortLike, name: string, key: Uint8Array) {
    this.#port = port
    port.postMessage({ method: 'init', name, key } satisfies SearchIndexInit)
    port.addEventListener('message', event => {
      const answer = event.data as SearchIndexAnswer
      const pending = this.#pending.get(answer.id)
      if (!pending) return
      this.#pending.delete(answer.id)
      if ('error' in answer) pending.reject(new Error(answer.error))
      else pending.resolve(answer.result)
    })
  }

  #send(request: SearchIndexCall): Promise<unknown> {
    const id = this.#nextId
    this.#nextId += 1
    return new Promise((resolve, reject) => {
      this.#pending.set(id, { resolve, reject })
      this.#port.postMessage({ ...request, id })
    })
  }

  async saveEntries(entries: readonly IndexedMessage[]): Promise<void> {
    await this.#send({ method: 'saveEntries', entries })
  }

  async deleteEntry(messageId: string): Promise<void> {
    await this.#send({ method: 'deleteEntry', messageId })
  }

  async fetchMatches(
    roomId: string | null,
    filter: SearchFilter
  ): Promise<readonly IndexedMessage[]> {
    return (await this.#send({
      method: 'fetchMatches',
      roomId,
      filter
    })) as readonly IndexedMessage[]
  }

  async close(): Promise<void> {
    await this.#send({ method: 'close' })
  }
}
