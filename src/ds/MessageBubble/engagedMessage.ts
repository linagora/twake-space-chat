import { flushSync } from 'react-dom'

const ROW = '[data-message]'

let pointed: Element | null = null
let focused: Element | null = null
const listeners = new Set<() => void>()

const rowOf = (node: EventTarget | null): Element | null =>
  node instanceof Element ? node.closest(ROW) : null

const relatedOf = (event: Event): EventTarget | null =>
  event instanceof MouseEvent || event instanceof FocusEvent
    ? event.relatedTarget
    : null

function set(nextPointed: Element | null, nextFocused: Element | null): void {
  if (nextPointed === pointed && nextFocused === focused) return
  pointed = nextPointed
  focused = nextFocused
  for (const listener of listeners) listener()
}

const onPointerOver = (event: Event): void => {
  set(rowOf(event.target), focused)
}
const onPointerOut = (event: Event): void => {
  set(rowOf(relatedOf(event)), focused)
}
const onPointerDown = (event: Event): void => {
  flushSync(() => {
    onPointerOver(event)
  })
}
const onFocusIn = (event: Event): void => {
  set(pointed, rowOf(event.target))
}
const onFocusOut = (event: Event): void => {
  set(pointed, rowOf(relatedOf(event)))
}

const HANDLERS: readonly [string, (event: Event) => void][] = [
  ['pointerover', onPointerOver],
  ['pointerdown', onPointerDown],
  ['pointerout', onPointerOut],
  ['focusin', onFocusIn],
  ['focusout', onFocusOut]
]

export function subscribeEngaged(listener: () => void): () => void {
  if (listeners.size === 0)
    for (const [type, handler] of HANDLERS)
      document.addEventListener(type, handler, true)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0) return
    for (const [type, handler] of HANDLERS)
      document.removeEventListener(type, handler, true)
    pointed = null
    focused = null
  }
}

export const isEngagedRow = (row: Element | null): boolean =>
  row !== null && (row === pointed || row === focused)

export function point(row: Element | null): void {
  set(row, focused)
}
