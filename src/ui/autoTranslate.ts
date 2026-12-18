export interface AutoTranslateJob {
  isReady: () => boolean
  translate: () => Promise<string | null>
}

export type MessageTranslationState =
  | { status: 'working'; text: string }
  /** `original`: put aside by « Original », « Translate » shows it again. */
  | { status: 'done' | 'original'; text: string; translation: string }

export type AutoTranslation =
  | MessageTranslationState
  /**
   * No translation (failed, dropped by the cap, or « Original » before one
   * came): never by itself again.
   */
  | { status: 'none'; text: string }

const CACHE_SIZE = 500
const PER_MINUTE = 20
const MINUTE_MS = 60_000

const tried = new Map<string, AutoTranslation>()
const startedAt: number[] = []
let queue: Promise<void> = Promise.resolve()

const listeners = new Set<() => void>()

function put(eventId: string, entry: AutoTranslation): void {
  tried.delete(eventId)
  tried.set(eventId, entry)
  const oldest = tried.keys().next().value
  if (tried.size > CACHE_SIZE && oldest !== undefined) tried.delete(oldest)
  listeners.forEach(listener => {
    listener()
  })
}

export function subscribeAutoTranslations(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function readAutoTranslation(
  eventId: string
): AutoTranslation | undefined {
  return tried.get(eventId)
}

export function keepChoice(
  eventId: string,
  text: string,
  status: 'done' | 'original'
): void {
  const entry = tried.get(eventId)
  if (entry && 'translation' in entry && entry.text === text) {
    put(eventId, { ...entry, status })
  } else if (status === 'original') {
    put(eventId, { status: 'none', text })
  }
}

function takeSlot(now: number): boolean {
  while (startedAt[0] !== undefined && now - startedAt[0] >= MINUTE_MS) {
    startedAt.shift()
  }
  if (startedAt.length >= PER_MINUTE) return false
  startedAt.push(now)
  return true
}

async function translateOne(
  eventId: string,
  text: string,
  job: AutoTranslateJob
): Promise<void> {
  let translation: string | null = null
  try {
    translation = await job.translate()
  } catch {
    // Silent on purpose: no toast for what the user did not ask, the
    // original stays
  }
  if (tried.get(eventId)?.status !== 'working') return
  put(
    eventId,
    translation === null
      ? { status: 'none', text }
      : { status: 'done', text, translation }
  )
}

export function requestAutoTranslation(
  eventId: string,
  text: string,
  job: AutoTranslateJob
): void {
  if (tried.has(eventId) || !job.isReady()) return
  if (!takeSlot(Date.now())) {
    put(eventId, { status: 'none', text })
    return
  }
  put(eventId, { status: 'working', text })
  queue = queue.then(() => translateOne(eventId, text, job))
}

let observer: IntersectionObserver | null = null
const watchers = new Map<Element, Set<(isOn: boolean) => void>>()

export function watchOnScreen(
  element: Element,
  onChange: (isOn: boolean) => void
): () => void {
  if (typeof IntersectionObserver === 'undefined') return () => undefined
  observer ??= new IntersectionObserver(entries => {
    for (const entry of entries) {
      watchers.get(entry.target)?.forEach(watcher => {
        watcher(entry.isIntersecting)
      })
    }
  })
  const own = watchers.get(element) ?? new Set()
  own.add(onChange)
  watchers.set(element, own)
  observer.observe(element)
  return () => {
    own.delete(onChange)
    if (own.size > 0) return
    watchers.delete(element)
    observer?.unobserve(element)
    if (watchers.size === 0) {
      observer?.disconnect()
      observer = null
    }
  }
}
