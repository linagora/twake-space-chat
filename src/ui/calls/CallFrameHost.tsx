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

function findSlot(): Element | null {
  const windowSlot = document.querySelector(`${SLOT}[data-layer="window"]`)
  if (windowSlot) return windowSlot
  return document.querySelector(SLOT)
}

function wanted(
  slot: Element | null,
  layers: { room: number; window: number }
): Written {
  if (!slot) return { visibility: 'hidden' }
  const rect = slot.getBoundingClientRect()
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

export function CallFrameHost(): ReactElement | null {
  const { t } = useI18n()
  const { app } = useChatApp()
  const { zIndex } = useTheme()
  const room = zIndex.appBar + 1
  const windowLayer = zIndex.drawer + 1
  const isOpen = useFrameState() !== 'none'
  const ref = useRef<HTMLDivElement>(null)
  const frame = app.callFrame
  useEffect(() => {
    const host = ref.current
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
