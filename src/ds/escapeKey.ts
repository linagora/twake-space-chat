import { isImeKey } from './imeEnter'

const CLAIMED = 'data-claims-escape'

export const claimsEscape = { [CLAIMED]: '' }

export const isEscapeClaimed = (): boolean =>
  document.querySelector(`[${CLAIMED}]`) !== null

export function isFreeEscape(
  event: globalThis.KeyboardEvent,
  own: Element | null
): boolean {
  if (event.key !== 'Escape' || event.defaultPrevented || isImeKey(event))
    return false
  const target =
    event.target !== null && 'closest' in event.target
      ? (event.target as Element)
      : null
  const layer = target?.closest(
    '[role="menu"],[role="dialog"]:not([aria-modal="false"]),[role="listbox"]'
  )
  return !layer || layer === own
}
