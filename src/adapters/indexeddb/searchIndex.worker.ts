// The worker of the search index: the first message names the database, the
// next ones are the requests (searchIndexWorker.ts)
import { IndexedDbSearchIndex } from './IndexedDbSearchIndex'
import {
  serveSearchIndex,
  type MessagePortLike,
  type SearchIndexInit
} from './searchIndexWorker'

// The global scope of the worker, seen as a port (the dom types know no worker)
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
