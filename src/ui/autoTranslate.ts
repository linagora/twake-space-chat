/**
 * The brakes of the automatic translation by the Scribe (D617), for the whole
 * tab: each message once, one request at a time, at most 20 a minute, and a
 * cache in memory, never on disk. No React here: the bubbles read it through
 * `useMessageTranslation` (MessageTranslation.tsx).
 */

/** What the bubble hands over: whether the Scribe can start, and the call. */
export interface AutoTranslateJob {
  /** Signed in to the Scribe: the SSO is never opened by itself. */
  isReady: () => boolean
  /** The translation, or null when the Scribe failed (silent). */
  translate: () => Promise<string | null>
}

/** The translation of one text: asked, or there and shown or put aside. */
export type MessageTranslationState =
  | { status: 'working'; text: string }
  /** `original`: put aside by « Original », « Translate » shows it again. */
  | { status: 'done' | 'original'; text: string; translation: string }

/** A message tried once: the translation is kept with the text it is of. */
export type AutoTranslation =
  | MessageTranslationState
  /**
   * No translation (failed, dropped by the cap, or « Original » before one
   * came): never by itself again.
   */
  | { status: 'none'; text: string }

// ponytail: per-tab ceilings. Past 500 messages, the oldest is forgotten and
// would be asked again if seen again, still under the cap of 20 a minute; a
// shared worker would make them per browser if the load asks for it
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
  // A Map keeps the order of insertion: the first key is the oldest
  const oldest = tried.keys().next().value
  if (tried.size > CACHE_SIZE && oldest !== undefined) tried.delete(oldest)
  listeners.forEach(listener => {
    listener()
  })
}

/** For useSyncExternalStore: called on any change of any message. */
export function subscribeAutoTranslations(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** What was tried for a message; undefined: never yet. */
export function readAutoTranslation(
  eventId: string
): AutoTranslation | undefined {
  return tried.get(eventId)
}

/**
 * Keeps what the reader last chose for a message: its translation (`done`) or
 * its original, which is then never replaced by itself. A translation of this
 * text stays in the store either way; without one, « original » records that
 * the message is not to be translated by itself, and `done` records nothing.
 *
 * Used by: `useMessageTranslation`.
 */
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

/** Within the cap, counting this one; the requests of the last minute only. */
function takeSlot(now: number): boolean {
  while (startedAt[0] !== undefined && now - startedAt[0] >= MINUTE_MS) {
    startedAt.shift()
  }
  if (startedAt.length >= PER_MINUTE) return false
  startedAt.push(now)
  return true
}

/** One request, its answer kept unless « Original » came meanwhile. */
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
  // « Original » came meanwhile, or the entry was forgotten
  if (tried.get(eventId)?.status !== 'working') return
  put(
    eventId,
    translation === null
      ? { status: 'none', text }
      : { status: 'done', text, translation }
  )
}

/**
 * Asks the Scribe for a message, behind the ones already asked (FIFO, one in
 * flight). Nothing when it was tried already or the Scribe is not signed in
 * (asked again once it is). Past the cap of the minute it is dropped, not
 * queued nor asked later: it stays in its language, « Translate » still works.
 */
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

// One observer for the tab, on the viewport: it clips by every scrolling
// parent. ponytail: a window over the timeline (a thread) does not hide a
// message from it; the user-there gate and the cap bound the cost
let observer: IntersectionObserver | null = null
const watchers = new Map<Element, Set<(isOn: boolean) => void>>()

/**
 * Calls `onChange` as `element` comes on screen or leaves it (real
 * intersection, no margin). Without IntersectionObserver, never: no request.
 */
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
