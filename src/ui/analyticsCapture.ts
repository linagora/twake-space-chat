import { type InputMethod } from '@/application/analytics/events'

export const INTERACTIVE =
  'button, a, summary, input, textarea, [contenteditable=true], ' +
  '[role=button], [role=menuitem], [role=menuitemcheckbox], ' +
  '[role=menuitemradio], [role=tab], [role=option], ' +
  '[role=switch], [role=checkbox], [role=radio], [role=textbox], ' +
  '[role=searchbox], [role=combobox]'

const ROLES = [
  'button',
  'link',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'tab',
  'option',
  'switch',
  'checkbox',
  'radio',
  'summary',
  'textbox'
] as const
type ClickRole = (typeof ROLES)[number]

const CHOICES: readonly string[] = [
  'switch',
  'checkbox',
  'radio',
  'menuitemcheckbox',
  'menuitemradio'
]

const TEST_ID = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/

export function staticIdOr(id: string | null | undefined): string {
  return id && TEST_ID.test(id) ? id : 'unknown'
}

export interface ClickTarget {
  target: string
  role: ClickRole
  checked?: boolean
}

export function isElement(node: unknown): node is Element {
  return (node as Node | null)?.nodeType === 1
}

function isField(element: Element, tag: string): boolean {
  return (
    tag === 'input' ||
    tag === 'textarea' ||
    element.getAttribute('contenteditable') === 'true' ||
    ['textbox', 'searchbox', 'combobox'].includes(
      element.getAttribute('role') ?? ''
    )
  )
}

function roleOf(element: Element): ClickRole {
  const given = element.getAttribute('role') as ClickRole | null
  if (given && ROLES.includes(given)) return given
  const tag = element.tagName.toLowerCase()
  if (tag === 'a') return 'link'
  if (tag === 'summary') return 'summary'
  const type = element.getAttribute('type')
  if (tag === 'input' && (type === 'radio' || type === 'checkbox')) return type
  return isField(element, tag) ? 'textbox' : 'button'
}

function checkedOf(element: Element, role: ClickRole): boolean | undefined {
  const type = element.getAttribute('type')
  if (
    element.tagName.toLowerCase() === 'input' &&
    (type === 'checkbox' || type === 'radio')
  ) {
    return (element as HTMLInputElement).checked
  }
  if (!CHOICES.includes(role)) return undefined
  if (role === 'radio' || role === 'menuitemradio') return true
  return element.getAttribute('aria-checked') !== 'true'
}

export function resolveClickTarget(
  from: EventTarget | null
): ClickTarget | null {
  if (!isElement(from)) return null
  const element = from.closest(INTERACTIVE)
  if (!element) return null
  const role = roleOf(element)
  const checked = checkedOf(element, role)
  return {
    target: staticIdOr(
      element.closest('[data-testid]')?.getAttribute('data-testid')
    ),
    role,
    ...(checked !== undefined && { checked })
  }
}

export function inputOf(event: MouseEvent): InputMethod {
  const { pointerType } = event as Partial<PointerEvent>
  if (pointerType === 'touch') return 'touch'
  return pointerType === '' || event.detail === 0 ? 'keyboard' : 'pointer'
}

export function createVisibleClock(
  now: () => number,
  isVisible: boolean
): { setVisible: (isVisible: boolean) => void; take: () => number } {
  let total = 0
  let since: number | null = isVisible ? now() : null
  const settle = (): void => {
    if (since === null) return
    total += now() - since
    since = now()
  }
  return {
    setVisible: visible => {
      settle()
      since = visible ? now() : null
    },
    take: () => {
      settle()
      const taken = Math.round(total)
      total = 0
      return taken
    }
  }
}

const VIEWS = [
  '/embed/rooms/:roomId',
  '/embed/new/:kind',
  '/rooms/:roomId',
  '/new/:kind',
  '/new',
  '/folders/new',
  '/folders/edit/:name',
  '/folders/builtin/:builtin',
  '/activity',
  '/contacts',
  '/settings/:section',
  '/settings',
  '/'
]

function matches(pattern: string, pathname: string): boolean {
  const want = pattern.split('/').filter(Boolean)
  const got = pathname.split('/').filter(Boolean)
  const isPrefix = pattern === '/rooms/:roomId'
  if (isPrefix ? got.length < want.length : got.length !== want.length) {
    return false
  }
  return want.every((part, i) => part.startsWith(':') || part === got[i])
}

export function viewOf(pathname: string): string {
  return VIEWS.find(pattern => matches(pattern, pathname)) ?? '*'
}

export interface RageBurst {
  target: string
  view: string
  count: number
}

export const RAGE_WINDOW_MS = 1000
const RAGE_MIN_CLICKS = 3

export function createRageDetector(): {
  click: (target: string, view: string, at: number) => RageBurst | null
  flush: () => RageBurst | null
} {
  let burst: (RageBurst & { firstAt: number }) | null = null
  const flush = (): RageBurst | null => {
    const ended = burst
    burst = null
    if (!ended || ended.count < RAGE_MIN_CLICKS) return null
    return { target: ended.target, view: ended.view, count: ended.count }
  }
  return {
    click: (target, view, at) => {
      if (target === 'unknown') return null
      if (burst?.target === target && at - burst.firstAt <= RAGE_WINDOW_MS) {
        burst.count += 1
        return null
      }
      const told = flush()
      burst = { target, view, count: 1, firstAt: at }
      return told
    },
    flush
  }
}
