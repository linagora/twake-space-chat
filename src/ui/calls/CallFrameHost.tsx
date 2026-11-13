import { useEffect, useRef, type ReactElement } from 'react'

import { useTheme } from '@linagora/twake-mui'

import { FrameHost } from '@/ds/CallFrame/CallFrame'

import { useChatApp } from '../chatAppContext'
import { useI18n } from '../useI18n'
import { useFrameState } from './useCall'

type Written = Partial<
  Record<'left' | 'top' | 'width' | 'height' | 'visibility' | 'zIndex', string>
>

const SLOT = '[data-testid="call-frame-slot"]'

/** The slot to follow: the one of the window wins, wherever it is in the document. */
function findSlot(): Element | null {
  const windowSlot = document.querySelector(`${SLOT}[data-layer="window"]`)
  if (windowSlot) return windowSlot
  return document.querySelector(SLOT)
}

/** What the host should look like now, from the slot and the two layers. */
function wanted(
  slot: Element | null,
  layers: { room: number; window: number }
): Written {
  if (!slot) return { visibility: 'hidden' }
  const rect = slot.getBoundingClientRect()
  // No room (a column 0 wide on a phone): a visible 0 by 0 box would sit in
  // the way of what is under it (D664)
  const empty = !rect.width || !rect.height
  const px = (value: number): string => `${String(value)}px`
  return {
    visibility: empty ? 'hidden' : 'visible',
    left: px(rect.left),
    top: px(rect.top),
    width: px(rect.width),
    height: px(rect.height),
    zIndex: String(
      slot.getAttribute('data-layer') === 'window' ? layers.window : layers.room
    )
  }
}

/**
 * Puts the host over the slot, or hides it when there is none. Writes only
 * what differs from `done`, since a style write costs a recalculation even
 * with the same value.
 */
function lay(
  host: HTMLElement,
  done: Written,
  layers: { room: number; window: number }
): void {
  for (const [name, value] of Object.entries(wanted(findSlot(), layers))) {
    const key = name as keyof Written
    if (done[key] === value) continue
    host.style[key] = value
    done[key] = value
  }
}

/**
 * The one element in which the adapter draws the call of Meet in a frame
 * (D657). Mounted once above the routes: the iframe never changes parent
 * (moving it reloads it, which leaves the call).
 *
 * How it works: while a frame lives (`frameState` is not `none`) it is
 * `position: fixed`, laid over the CallFrameSlot that the room, the window of
 * the call or the page of Twake Space draws, by a `requestAnimationFrame` loop
 * that writes the rectangle straight into its style (no React render per
 * frame). With no slot it is hidden, still mounted. It hands itself to the
 * port at the start (`attach`) and takes itself back at the end (`attach(null)`),
 * never at a change of slot.
 *
 * Used by: RoomsScreen, beside MailComposeHost.
 */
export function CallFrameHost(): ReactElement | null {
  const { t } = useI18n()
  const { app } = useChatApp()
  const { zIndex } = useTheme()
  // The room: over the cover of the page of Twake Space, under the windows of
  // the threads. The window of the call: over those, under the window itself.
  const room = zIndex.appBar + 1
  const windowLayer = zIndex.drawer + 1
  const isOpen = useFrameState() !== 'none'
  const ref = useRef<HTMLDivElement>(null)
  const frame = app.callFrame
  useEffect(() => {
    const host = ref.current
    // The host is rendered only while a frame lives, so no host means closed;
    // `isOpen` stays in the deps to run the effect again when it opens.
    if (!host) return
    const done: Written = {}
    const layers = { room, window: windowLayer }
    lay(host, done, layers)
    const loop = (): void => {
      lay(host, done, layers)
      id = requestAnimationFrame(loop)
    }
    let id = requestAnimationFrame(loop)
    frame?.attach(host)
    return () => {
      cancelAnimationFrame(id)
      frame?.attach(null)
    }
  }, [isOpen, frame, room, windowLayer])
  if (!isOpen) return null
  return <FrameHost ref={ref} label={t('call.frameTitle')} />
}
