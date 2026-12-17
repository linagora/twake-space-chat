import { useRef, useState, type FocusEvent, type RefObject } from 'react'

import { useMediaQuery, useTheme } from '@linagora/twake-mui'

const JITTER = 5

function nextHidden(top: number, last: number, height = 0): boolean | null {
  const delta = top - last
  if (top <= JITTER || delta <= -JITTER) return false
  if (delta >= JITTER && top >= height) return true
  return null
}

function isRebound(
  top: number,
  last: number,
  scroller: HTMLElement | null | undefined
): boolean {
  const end = scroller ? scroller.scrollHeight - scroller.clientHeight : 0
  return end > 0 && top > JITTER && top >= end && top < last
}

function isTextField(target: EventTarget): boolean {
  return (
    target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement
  )
}

export function useCollapsingHeader(locked: boolean): {
  isPhone: boolean
  collapsed: boolean
  headerRef: RefObject<HTMLDivElement | null>
  onScroll: (scrollTop: number) => void
  focusProps: {
    onFocus: (event: FocusEvent<HTMLElement>) => void
    onBlur: (event: FocusEvent<HTMLElement>) => void
  }
} {
  const isPhone = useMediaQuery(useTheme().breakpoints.down('md'), {
    noSsr: true
  })
  const [isHidden, setIsHidden] = useState(false)
  const [hasFocus, setHasFocus] = useState(false)
  const last = useRef(0)
  const headerRef = useRef<HTMLDivElement>(null)

  const onScroll = (top: number): void => {
    const scroller = headerRef.current?.parentElement
    if (isRebound(top, last.current, scroller)) {
      last.current = top
      return
    }
    const next = nextHidden(top, last.current, headerRef.current?.offsetHeight)
    if (next === null) return
    setIsHidden(next)
    last.current = top
  }

  return {
    isPhone,
    collapsed: isPhone && isHidden && !locked && !hasFocus,
    headerRef,
    onScroll,
    focusProps: {
      onFocus: event => {
        setHasFocus(isTextField(event.target))
      },
      onBlur: event => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setHasFocus(false)
      }
    }
  }
}
