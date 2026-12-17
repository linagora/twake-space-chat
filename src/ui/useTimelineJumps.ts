import { useMutation } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, type RefObject } from 'react'
import { useSearchParams } from 'react-router'

import { type ChatView } from '@/application/useCases/fetchChatView'
import { type Message } from '@/domain/message'

import { type PlacedMessage } from './scrollMemory'
import { useLinkKey } from './useLinkKey'

const MAX_DATE_PAGES = 20
export const BEGINNING_DATE = '1970-01-01'

type SetSearchParams = ReturnType<typeof useSearchParams>[1]

export function dayStartOf(date: string | null): number | null {
  return date ? new Date(`${date}T00:00:00`).getTime() : null
}

export function windowSinceOf(date: string | null): number | null {
  return date === BEGINNING_DATE ? null : dayStartOf(date)
}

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
  onAnchor: (anchorEventId: string | null) => void
  toBottom: () => void
  atBottomRef: RefObject<boolean>
  placeRef: RefObject<PlacedMessage | null>
}): {
  stickToBottom: () => void
  dropLink: () => void
} {
  const linkKey = useLinkKey()
  const link = focusEventId && `${linkKey}\n${focusEventId}`
  const endedLink = useRef<string | null>(null)
  const leaveAddress = useLeaveAddress()
  const stickToBottom = useCallback((): void => {
    endedLink.current = link
    if (link) leaveAddress()
    onAnchor(null)
    toBottom()
  }, [link, leaveAddress, onAnchor, toBottom])
  const isFocusLoaded = messages.some(message => message.id === focusEventId)
  useEffect(() => {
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
  readFirstMessageId: () => Promise<string | null>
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
      setSearchParams(
        params => {
          params.delete('date')
          return params
        },
        { replace: true }
      )
    }
  })
  useEffect(() => {
    reset()
  }, [focusDate, reset])
  const tries = useRef(0)
  useEffect(() => {
    const isBeginning = focusDate === BEGINNING_DATE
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

async function showBeginning(
  readFirstMessageId: () => Promise<string | null>,
  view: ChatView | null | undefined,
  setSearchParams: SetSearchParams
): Promise<void> {
  const id = await readFirstMessageId()
  if (id) setSearchParams({ event: id }, { replace: true })
  else showDay(view?.messages ?? [], 0, setSearchParams)
}

function startsAfter(view: ChatView, start: number): boolean {
  const oldest = view.messages[0]
  return Boolean(oldest && oldest.sentAt > start && view.hasOlderMessages)
}

function showDay(
  messages: readonly Message[],
  start: number,
  setSearchParams: SetSearchParams
): void {
  const target =
    messages.find(message => message.sentAt >= start) ?? messages.at(-1)
  setSearchParams(target ? { event: target.id } : {}, { replace: true })
}
