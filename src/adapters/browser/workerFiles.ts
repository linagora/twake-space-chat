import { WORKER_FILES_META } from '@/domain/workerFilesMeta'
import { ignoreExpected } from '@/domain/expected'
import { STORAGE_KEYS } from '@/domain/extensions'

// The worker discovers its chunks one after the other, and the wasm last, once
// the homeserver has answered. The page fetches them together into the HTTP
// cache, where the worker finds them, or joins the download under way.
export async function fetchWorkerFiles(): Promise<void> {
  const listed = document.querySelector<HTMLMetaElement>(
    `meta[name="${WORKER_FILES_META}"]`
  )?.content
  // Once per build: a reload would only read them from the cache twice
  if (!listed || localStorage.getItem(STORAGE_KEYS.workerFiles) === listed)
    return
  const files = listed.split(' ')
  // Without shared workers the page runs the client, from other chunks
  const wanted =
    typeof SharedWorker === 'undefined'
      ? files.filter(file => file.endsWith('.wasm'))
      : files
  try {
    await Promise.all(wanted.map(fetchIntoCache))
    localStorage.setItem(STORAGE_KEYS.workerFiles, listed)
  } catch (error) {
    ignoreExpected(error, 'the worker asks for the file again and reports it')
  }
}

async function fetchIntoCache(file: string): Promise<void> {
  const response = await fetch(file, { priority: 'low' })
  if (!response.ok) throw new Error(`HTTP ${String(response.status)}`)
  await response.arrayBuffer()
}
