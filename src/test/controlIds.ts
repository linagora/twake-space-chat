import { INTERACTIVE, resolveClickTarget } from '@/ui/analyticsCapture'

function isInert(control: Element): boolean {
  return (
    (control instanceof HTMLInputElement && control.type === 'hidden') ||
    control.getAttribute('aria-hidden') === 'true'
  )
}

function describe(control: Element, problem: string): string {
  const name =
    control.getAttribute('aria-label') ??
    control.textContent.trim().slice(0, 30)
  const role = control.getAttribute('role') ?? control.tagName.toLowerCase()
  return `${problem}: <${role}> "${name}"`
}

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
