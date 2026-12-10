import { useMutation } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, type RefObject } from 'react'
import { useSearchParams } from 'react-router'

import { type ChatView } from '@/application/useCases/fetchChatView'
import { type Message } from '@/domain/message'

import { type PlacedMessage } from './scrollMemory'
import { useLinkKey } from './useLinkKey'

/**
 * Pages read back to reach a date (`?date=`), 30 messages each.
 * ponytail: the live timeline paged back; a timeline around the event of
 * `/timestamp_to_event` if users jump further than 600 messages
 */
const MAX_DATE_PAGES = 20
/** « Jump to the beginning » is a jump to this day: the server names the first message. */
export const BEGINNING_DATE = '1970-01-01'

type SetSearchParams = ReturnType<typeof useSearchParams>[1]

/** The start of the day of `?date=`, epoch ms, or null without one. */
export function dayStartOf(date: string | null): number | null {
  return date ? new Date(`${date}T00:00:00`).getTime() : null
}

/**
 * The `since` the timeline window reaches for `?date=`: none for the
 * beginning, which is reached through `?event=` (the first message the server
 * names). A `since` of 1970 would mount every kept message while that answer
 * is pending (#1357).
 */
export function windowSinceOf(date: string | null): number | null {
  return date === BEGINNING_DATE ? null : dayStartOf(date)
}

/**
 * A linked message (`?event=`: a pin, a search result, a link): scrolled
 * to when it is held, else reached by one jump (`onAnchor`: ChatPane reads
 * the view around it). Each link counts, even to the message already linked
 * (a pinned message pressed again after the reader went down): `useLinkKey`
 * tells a new press from a write that keeps the address.
 *
 * How it works: `endedLink` (a ref) holds the link the reader reached or
 * left, so only a new one moves them again, never a page, a sync or the
 * search that keeps it in the address. Once reached, the address lets the
 * jump go, so Back and a reload do not repeat it.
 *
 * Used by: useTimelineHistory.
 */
export function useLinkJump({
  focusEventId,
  messages,
  anchorEventId,
  onAnchor,
  toBottom,
  atBottomRef,
  placeRef
}: {
  focusEventId: string | null
  messages: readonly Message[]
  anchorEventId: string | null | undefined
  /** Jumps to a message far back, or back to the latest messages (null). */
  onAnchor: (anchorEventId: string | null) => void
  toBottom: () => void
  atBottomRef: RefObject<boolean>
  placeRef: RefObject<PlacedMessage | null>
}): {
  /** Down to the latest messages: the link ends, the view far back goes. */
  stickToBottom: () => void
  /** The view far back met the latest messages: its link goes with it. */
  dropLink: () => void
} {
  const linkKey = useLinkKey()
  const link = focusEventId && `${linkKey}\n${focusEventId}`
  const endedLink = useRef<string | null>(null)
  const leaveAddress = useLeaveAddress()
  const stickToBottom = useCallback((): void => {
    endedLink.current = link
    if (link) leaveAddress()
    // The latest view comes in place of the one far back; the Effect that
    // keeps the bottom shows its end once it renders
    onAnchor(null)
    toBottom()
  }, [link, leaveAddress, onAnchor, toBottom])
  const isFocusLoaded = messages.some(message => message.id === focusEventId)
  useEffect(() => {
    // Gone from the address: Back to it is a link again
    if (!focusEventId) endedLink.current = null
    if (!focusEventId || endedLink.current === link) return
    if (!isFocusLoaded) {
      if (anchorEventId !== focusEventId) onAnchor(focusEventId)
      return
    }
    endedLink.current = link
    atBottomRef.current = false
    placeRef.current = null
    document
      .getElementById(`message-${focusEventId}`)
      ?.scrollIntoView({ block: 'center' })
    leaveAddress()
  }, [
    focusEventId,
    link,
    leaveAddress,
    isFocusLoaded,
    anchorEventId,
    onAnchor,
    atBottomRef,
    placeRef
  ])
  return {
    stickToBottom,
    dropLink: () => {
      endedLink.current = link
      onAnchor(null)
    }
  }
}

/**
 * Takes the jump (`?event=`) out of the address, replacing it, so Back and
 * a reload do not repeat it. A search keeps its message there (`q`).
 */
function useLeaveAddress(): () => void {
  const [searchParams, setSearchParams] = useSearchParams()
  const isSearchShown = searchParams.has('q')
  return useCallback((): void => {
    if (isSearchShown) return
    setSearchParams(
      params => {
        params.delete('event')
        return params
      },
      { replace: true }
    )
  }, [isSearchShown, setSearchParams])
}

/**
 * « Go to a date » (`?date=`): reads the history back to that day, then
 * shows its first message as a linked one (`?event=`).
 *
 * How it works: an Effect asks one server page at a time (a TanStack Query
 * mutation of `readOlderPage`), waits for it, and looks again at the view;
 * up to MAX_DATE_PAGES pages. What is held already shows at once: the
 * window of useTimelineWindow reaches the day, so only pages from the
 * server count. « Jump to the beginning » (BEGINNING_DATE) pages nothing:
 * one request names the first message of the room (`readFirstMessageId`)
 * and the link jump (`?event=`) reads the view around it, so the window
 * stays small (D628). Once that request is answered the Effect waits:
 * the address leaves the date in a React transition, later than the
 * mutation's success, and asking again in that gap interrupted the
 * transition, again and again (#1357). `reset()` on a new date lets a
 * second press ask once more. A request that fails ends the jump
 * (`onFailed` shows the error); the date goes on to ask again only once it
 * changes.
 *
 * Used by: useTimelineHistory.
 */
export function useDateJump({
  focusDate,
  view,
  readOlderPage,
  readFirstMessageId,
  onFailed
}: {
  focusDate: string | null
  view: ChatView | null | undefined
  readOlderPage: () => Promise<void>
  /** The first message of the room, from the server; null: none known. */
  readFirstMessageId: () => Promise<string | null>
  /** The server refused a page or the first message: tell the reader. */
  onFailed?: () => void
}): void {
  const [, setSearchParams] = useSearchParams()
  const { mutate, isPending, isError, isSuccess, reset } = useMutation({
    mutationFn: async (isBeginning: boolean) => {
      if (!isBeginning) return readOlderPage()
      return showBeginning(readFirstMessageId, view, setSearchParams)
    },
    onError: () => {
      onFailed?.()
      // The same menu entry pressed again is a new try
      setSearchParams(
        params => {
          params.delete('date')
          return params
        },
        { replace: true }
      )
    }
  })
  // A new date asks again; a failed one waits for it, never for the next view
  useEffect(() => {
    reset()
  }, [focusDate, reset])
  const tries = useRef(0)
  useEffect(() => {
    const isBeginning = focusDate === BEGINNING_DATE
    // A page on its way is waited for: the last one counts too. The beginning
    // was named: its address is on its way, ask no more
    const isWaiting = isPending || isError || (isBeginning && isSuccess)
    const step = nextDateStep(focusDate, view, isWaiting, tries.current)
    if (step === 'wait') return
    if (step === 'ask') {
      tries.current += 1
      mutate(isBeginning)
      return
    }
    tries.current = 0
    showDay(step.messages, step.start, setSearchParams)
  }, [focusDate, view, isPending, isError, isSuccess, mutate, setSearchParams])
}

/**
 * What the date Effect does next: wait, ask the server for one more page, or
 * show the day found (`start`: its first millisecond, in `messages`).
 */
function nextDateStep(
  focusDate: string | null,
  view: ChatView | null | undefined,
  isWaiting: boolean,
  tries: number
): 'wait' | 'ask' | { start: number; messages: readonly Message[] } {
  const start = dayStartOf(focusDate)
  if (start === null || !view || isWaiting) return 'wait'
  const canAsk = focusDate === BEGINNING_DATE || tries < MAX_DATE_PAGES
  return startsAfter(view, start) && canAsk
    ? 'ask'
    : { start, messages: view.messages }
}

/** Links the first message of the room, as the server names it. */
async function showBeginning(
  readFirstMessageId: () => Promise<string | null>,
  view: ChatView | null | undefined,
  setSearchParams: SetSearchParams
): Promise<void> {
  const id = await readFirstMessageId()
  // None named: the oldest message held is the beginning shown
  if (id) setSearchParams({ event: id }, { replace: true })
  else showDay(view?.messages ?? [], 0, setSearchParams)
}

/** The view starts after the day and the server holds older messages. */
function startsAfter(view: ChatView, start: number): boolean {
  const oldest = view.messages[0]
  return Boolean(oldest && oldest.sentAt > start && view.hasOlderMessages)
}

/** Links the first message of the day, or the last one before it, in place of the date. */
function showDay(
  messages: readonly Message[],
  start: number,
  setSearchParams: SetSearchParams
): void {
  const target =
    messages.find(message => message.sentAt >= start) ?? messages.at(-1)
  setSearchParams(target ? { event: target.id } : {}, { replace: true })
}
