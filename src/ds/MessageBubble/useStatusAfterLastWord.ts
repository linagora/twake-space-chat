import { type RefObject, useLayoutEffect } from 'react'

import { placeFlatStatus } from './placeFlatStatus'

const BLOCK_END = 'pre, blockquote, table'

function lastTextNode(root: Element): Text | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: n =>
      n.textContent?.trim() && !n.parentElement?.closest('[data-flat-status]')
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_REJECT
  })
  let last: Text | null = null
  for (let n = walker.nextNode(); n; n = walker.nextNode()) last = n as Text
  return last
}

function lastCharRect(node: Text): DOMRect | null {
  const end = node.data.trimEnd().length
  const range = document.createRange()
  range.setStart(node, end - 1)
  range.setEnd(node, end)
  const rects = range.getClientRects()
  return rects.item(rects.length - 1)
}

export function useStatusAfterLastWord(
  box: RefObject<HTMLElement | null>,
  status: RefObject<HTMLElement | null>,
  isOn: boolean,
  body: unknown
): void {
  useLayoutEffect(() => {
    const boxEl = box.current
    const statusEl = status.current
    if (!isOn || !boxEl || !statusEl || typeof ResizeObserver === 'undefined') {
      return
    }
    const place = (): void => {
      const spot = measure(boxEl, statusEl)
      const px = (n: number | undefined): string =>
        n === undefined ? '' : `${String(n)}px`
      Object.assign(statusEl.style, {
        left: px(spot?.left),
        top: px(spot?.top),
        right: spot ? 'auto' : '',
        bottom: spot ? 'auto' : ''
      })
    }
    const observer = new ResizeObserver(place)
    observer.observe(boxEl)
    return () => {
      observer.disconnect()
    }
  }, [box, status, isOn, body])
}

function measure(
  boxEl: HTMLElement,
  statusEl: HTMLElement
): { left: number; top: number } | null {
  const node = lastTextNode(boxEl)
  if (!node || node.parentElement?.closest(BLOCK_END)) return null
  const rect = lastCharRect(node)
  if (!rect) return null
  const boxRect = boxEl.getBoundingClientRect()
  const { width, height } = statusEl.getBoundingClientRect()
  return placeFlatStatus({
    lineRight: rect.right - boxRect.left,
    lineTop: Math.max(0, rect.top + rect.height / 2 - height / 2 - boxRect.top),
    boxWidth: boxRect.width,
    statusWidth: width,
    gap: 8
  })
}
