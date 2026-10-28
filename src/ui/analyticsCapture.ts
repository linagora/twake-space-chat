import { type InputMethod } from '@/application/analytics/events'

const INTERACTIVE =
  'button, a, summary, input, textarea, [contenteditable=true], ' +
  '[role=button], [role=menuitem], [role=tab], [role=option], ' +
  '[role=switch], [role=checkbox], [role=radio], [role=textbox], ' +
  '[role=searchbox], [role=combobox]'

/** The roles reported: an enum, never an attribute copied from the page. */
const ROLES = [
  'button',
  'link',
  'menuitem',
  'tab',
  'option',
  'switch',
  'checkbox',
  'radio',
  'summary',
  'textbox'
] as const
export type ClickRole = (typeof ROLES)[number]

/** A static test id only: an id of a room or user never looks like this. */
const TEST_ID = /^[a-z][a-z0-9-]{0,63}$/

export interface ClickTarget {
  target: string
  role: ClickRole
}

function roleOf(element: Element): ClickRole {
  const given = element.getAttribute('role') as ClickRole | null
  if (given && ROLES.includes(given)) return given
  const tag = element.tagName.toLowerCase()
  if (tag === 'a') return 'link'
  if (tag === 'summary') return 'summary'
  const type = element.getAttribute('type')
  if (tag === 'input' && (type === 'radio' || type === 'checkbox')) return type
  // A field: where the user went to type, never what they typed
  if (
    tag === 'input' ||
    tag === 'textarea' ||
    element.getAttribute('contenteditable') === 'true' ||
    ['textbox', 'searchbox', 'combobox'].includes(
      element.getAttribute('role') ?? ''
    )
  ) {
    return 'textbox'
  }
  return 'button'
}

/**
 * What was clicked: the nearest static `data-testid` and the role of the
 * interactive element, never its text, label, value or link. Null when the
 * click was not on an interactive element.
 */
export function resolveClickTarget(
  from: EventTarget | null
): ClickTarget | null {
  if (!(from instanceof Element)) return null
  const element = from.closest(INTERACTIVE)
  if (!element) return null
  const id = element.closest('[data-testid]')?.getAttribute('data-testid')
  return {
    target: id && TEST_ID.test(id) ? id : 'unknown',
    role: roleOf(element)
  }
}

/** A click with no pointer type came from the keyboard (Enter, Space). */
export function inputOf(event: MouseEvent): InputMethod {
  const { pointerType } = event as Partial<PointerEvent>
  if (pointerType === 'touch') return 'touch'
  return pointerType === '' || event.detail === 0 ? 'keyboard' : 'pointer'
}

/**
 * Counts the milliseconds a page is visible: it stops while hidden.
 * `take` returns the time since the last `take` and starts again.
 */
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

/**
 * The screens, as the route patterns of `RoomsScreen`: an id never leaves the
 * browser. The most specific first; a room counts its tabs and panes as the room.
 */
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

/** Whether a path is a pattern, segment by segment; a room also matches below. */
function matches(pattern: string, pathname: string): boolean {
  const want = pattern.split('/').filter(Boolean)
  const got = pathname.split('/').filter(Boolean)
  const isPrefix = pattern === '/rooms/:roomId'
  if (isPrefix ? got.length < want.length : got.length !== want.length) {
    return false
  }
  return want.every((part, i) => part.startsWith(':') || part === got[i])
}

/** The route pattern of a path, `*` for none. */
export function viewOf(pathname: string): string {
  return VIEWS.find(pattern => matches(pattern, pathname)) ?? '*'
}
