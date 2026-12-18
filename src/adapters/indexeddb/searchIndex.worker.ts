import { IndexedDbSearchIndex } from './IndexedDbSearchIndex'
import {
  serveSearchIndex,
  type MessagePortLike,
  type SearchIndexInit
} from './searchIndexWorker'

const port: MessagePortLike = {
  postMessage: message => {
    postMessage(message)
  },
  addEventListener: (type, listener) => {
    addEventListener(type, listener)
  }
}
const start = (event: { data: unknown }): void => {
  const init = event.data as Partial<SearchIndexInit>
  if (init.method !== 'init' || !init.name || !init.key) return
  removeEventListener('message', start)
  serveSearchIndex(port, new IndexedDbSearchIndex(init.name, init.key))
}
addEventListener('message', start)
