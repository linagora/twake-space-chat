import { INTERACTIVE, resolveClickTarget } from '@/ui/analyticsCapture'

/*
 * Need of 2026-11-09 (Clément): « every button and choice is tracked ». A
 * click is told by the static `data-testid` of its control (D404): every
 * control on screen needs its own, never one of a parent shared with other
 * controls, never one holding a name or an id.
 */

/**
 * What is never a control for the user: a hidden input, the shadow textarea
 * of a multiline field (it measures its height). A control disabled now is
 * clicked later: it counts.
 */
function isInert(control: Element): boolean {
  return (
    (control instanceof HTMLInputElement && control.type === 'hidden') ||
    control.getAttribute('aria-hidden') === 'true'
  )
}

/** How a failing control reads in the message of the test. */
function describe(control: Element, problem: string): string {
  const name =
    control.getAttribute('aria-label') ??
    control.textContent.trim().slice(0, 30)
  const role = control.getAttribute('role') ?? control.tagName.toLowerCase()
  return `${problem}: <${role}> "${name}"`
}

/**
 * The controls under `root` whose click would not be told by an id of their
 * own: none (`unknown`), not captured at all, or one carried by a wrapper that
 * holds other controls. A wrapper holding this control alone is fine (MUI
 * puts the id of a Switch or a TextField there).
 */
export function controlsWithoutOwnId(root: ParentNode): string[] {
  const found: string[] = []
  for (const control of root.querySelectorAll(INTERACTIVE)) {
    if (isInert(control)) continue
    const hit = resolveClickTarget(control)
    if (!hit) {
      found.push(describe(control, 'not captured'))
      continue
    }
    if (hit.target === 'unknown') {
      // The id refused, when there is one: why it is not static
      const refused = control
        .closest('[data-testid]')
        ?.getAttribute('data-testid')
      found.push(
        describe(control, refused ? `unknown (${refused})` : 'unknown')
      )
      continue
    }
    const carrier = control.closest('[data-testid]')
    if (!carrier || carrier === control) continue
    const others = [...carrier.querySelectorAll(INTERACTIVE)].filter(
      other => other !== control && !isInert(other)
    )
    if (carrier.matches(INTERACTIVE) || others.length > 0) {
      found.push(describe(control, `shares "${hit.target}"`))
    }
  }
  return found
}

/**
 * The test ids under `root`, and the targets of its controls, that hold one
 * of `privateWords` (a name, a localpart, a part of a room or user id).
 */
export function idsNamingPeople(
  root: ParentNode,
  privateWords: readonly string[]
): string[] {
  const ids = [...root.querySelectorAll('[data-testid]')].map(
    element => element.getAttribute('data-testid') ?? ''
  )
  const targets = [...root.querySelectorAll(INTERACTIVE)].map(
    control => resolveClickTarget(control)?.target ?? ''
  )
  const words = privateWords.map(word => word.toLowerCase())
  return [...new Set([...ids, ...targets])].filter(id =>
    words.some(word => id.toLowerCase().includes(word))
  )
}
