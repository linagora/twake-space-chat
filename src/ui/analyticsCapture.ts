import { type InputMethod } from '@/application/analytics/events'

/**
 * What a user clicks or types in: a click reaches `ui_clicked` only inside one.
 *
 * Used by: resolveClickTarget, and the specs listing the controls of a screen
 * (`src/test/controlIds.ts`).
 */
export const INTERACTIVE =
  'button, a, summary, input, textarea, [contenteditable=true], ' +
  '[role=button], [role=menuitem], [role=menuitemcheckbox], ' +
  '[role=menuitemradio], [role=tab], [role=option], ' +
  '[role=switch], [role=checkbox], [role=radio], [role=textbox], ' +
  '[role=searchbox], [role=combobox]'

/** The roles reported: an enum, never an attribute copied from the page. */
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

/** The roles of a choice: their click reports the state chosen. */
const CHOICES: readonly string[] = [
  'switch',
  'checkbox',
  'radio',
  'menuitemcheckbox',
  'menuitemradio'
]

/**
 * A static test id only: an id of a room or user never looks like this. The
 * screens build some from their enums (`rule-mentionsOfMe`,
 * `toggle-high_contrast`); a Matrix id holds `!`, `@` or `:`.
 */
const TEST_ID = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/

/**
 * The id as reported: itself when static, `unknown` otherwise.
 *
 * Used by: resolveClickTarget, watchDialogs.
 */
export function staticIdOr(id: string | null | undefined): string {
  return id && TEST_ID.test(id) ? id : 'unknown'
}

export interface ClickTarget {
  target: string
  role: ClickRole
  /** The state a switch, checkbox or radio is set to by this click. */
  checked?: boolean
}

/**
 * An element of any document: a node of the overlay of Twake Space (D111)
 * comes from another window, where `instanceof Element` is false.
 *
 * Used by: resolveClickTarget, watchDialogs.
 */
export function isElement(node: unknown): node is Element {
  return (node as Node | null)?.nodeType === 1
}

/** A field: where the user went to type, never what they typed. */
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

/**
 * The state this click chooses, or undefined for what is no choice. A native
 * box is already toggled when the click is captured; an element drawn with
 * `aria-checked` still shows the old state, and a radio is always chosen.
 */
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

/**
 * What was clicked: the nearest static `data-testid`, the role of the
 * interactive element and, for a choice, the state chosen; never its text,
 * label, value or link. Null when the click was not on an interactive element.
 */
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
