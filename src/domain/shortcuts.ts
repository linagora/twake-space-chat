export type ShortcutAction =
  'openSpotchat' | 'previousRoom' | 'nextRoom' | 'openThread' | 'closeThread'

export interface Shortcut {
  code: string
  mod: boolean
  alt: boolean
  shift: boolean
  label?: string
}

export type KeyboardLayout = ReadonlyMap<string, string>

export type ShortcutBindings = Readonly<Record<ShortcutAction, Shortcut>>

export type ShortcutCheck =
  | { ok: true }
  | { ok: false; reason: 'no_modifier' | 'reserved' }
  | { ok: false; reason: 'taken'; takenBy: ShortcutAction }

export const SHORTCUT_ACTIONS: readonly ShortcutAction[] = [
  'openSpotchat',
  'previousRoom',
  'nextRoom',
  'openThread',
  'closeThread'
]

const shortcut = (
  code: string,
  { mod = false, alt = false, shift = false } = {}
): Shortcut => ({ code, mod, alt, shift })

export const DEFAULT_SHORTCUTS: ShortcutBindings = {
  openSpotchat: shortcut('KeyK', { mod: true }),
  previousRoom: shortcut('ArrowUp', { alt: true }),
  nextRoom: shortcut('ArrowDown', { alt: true }),
  openThread: shortcut('KeyT', { alt: true }),
  closeThread: shortcut('KeyT', { alt: true, shift: true })
}

const BROWSER_KEYS: readonly Shortcut[] = [
  ...['KeyW', 'KeyT', 'KeyN', 'KeyQ', 'KeyR', 'KeyL'].map(code =>
    shortcut(code, { mod: true })
  ),
  shortcut('KeyT', { mod: true, shift: true }),
  shortcut('KeyN', { mod: true, shift: true }),
  ...[
    ...['KeyA', 'KeyC', 'KeyV', 'KeyX', 'KeyZ', 'KeyY'],
    ...['KeyF', 'KeyP', 'KeyS', 'KeyD']
  ].map(code => shortcut(code, { mod: true })),
  shortcut('KeyZ', { mod: true, shift: true })
]

const APP_KEYS: readonly Shortcut[] = [
  shortcut('Tab', { mod: true }),
  ...['KeyB', 'KeyI', 'KeyU'].map(code => shortcut(code, { mod: true })),
  ...['KeyX', 'KeyU', 'Digit7', 'Digit8', 'Digit9', 'KeyC'].map(code =>
    shortcut(code, { mod: true, shift: true })
  ),
  shortcut('KeyC', { mod: true, alt: true, shift: true }),
  shortcut('Enter', { mod: true }),
  shortcut('F6'),
  shortcut('F6', { shift: true })
]

function isBrowserKey(candidate: Shortcut, layout?: KeyboardLayout): boolean {
  const printed = layout?.get(candidate.code) ?? candidate.label ?? ''
  const code = /^[a-z]$/i.test(printed)
    ? `Key${printed.toUpperCase()}`
    : candidate.code
  return BROWSER_KEYS.some(reserved =>
    sameShortcut(reserved, { ...candidate, code })
  )
}

export const isKeyLabel = (key: string): boolean =>
  /^[^\p{C}\p{Z}\s]$/u.test(key)

const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph'])

export const sameShortcut = (a: Shortcut, b: Shortcut): boolean =>
  a.code === b.code && a.mod === b.mod && a.alt === b.alt && a.shift === b.shift

export function shortcutOf(
  event: KeyboardEvent,
  isMac: boolean
): Shortcut | null {
  if (MODIFIER_KEYS.has(event.key) || event.getModifierState('AltGraph'))
    return null
  return {
    code: event.code,
    mod: isMac ? event.metaKey || event.ctrlKey : event.ctrlKey,
    alt: event.altKey,
    shift: event.shiftKey
  }
}

export function matchesShortcut(
  expected: Shortcut,
  event: KeyboardEvent,
  isMac: boolean
): boolean {
  const pressed = shortcutOf(event, isMac)
  const hasOtherModifier = !isMac && event.metaKey
  return (
    pressed !== null && !hasOtherModifier && sameShortcut(pressed, expected)
  )
}

export function checkShortcut(
  candidate: Shortcut,
  action: ShortcutAction,
  bindings: ShortcutBindings,
  layout?: KeyboardLayout
): ShortcutCheck {
  if (
    isBrowserKey(candidate, layout) ||
    APP_KEYS.some(reserved => sameShortcut(reserved, candidate))
  )
    return { ok: false, reason: 'reserved' }
  if (!candidate.mod && !candidate.alt)
    return { ok: false, reason: 'no_modifier' }
  const takenBy = SHORTCUT_ACTIONS.find(
    other => other !== action && sameShortcut(bindings[other], candidate)
  )
  return takenBy ? { ok: false, reason: 'taken', takenBy } : { ok: true }
}

const KEY_LABELS: Readonly<Record<string, string>> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  BracketLeft: '[',
  BracketRight: ']',
  Minus: '-',
  Equal: '=',
  Backquote: '`',
  Escape: 'Esc'
}

const usLabel = (code: string): string =>
  KEY_LABELS[code] ?? code.replace(/^(Key|Digit)(.)$/, '$2')

function keyLabel(shortcut: Shortcut, layout?: KeyboardLayout): string {
  const printed = layout?.get(shortcut.code) ?? shortcut.label
  if (printed === undefined) return usLabel(shortcut.code)
  const capital = printed.toUpperCase()
  return capital.length === printed.length ? capital : printed
}

export function formatShortcut(
  shortcut: Shortcut,
  isMac: boolean,
  layout?: KeyboardLayout
): string {
  return [
    ...(shortcut.mod ? [isMac ? '⌘' : 'Ctrl'] : []),
    ...(shortcut.alt ? [isMac ? '⌥' : 'Alt'] : []),
    ...(shortcut.shift ? [isMac ? '⇧' : 'Shift'] : []),
    keyLabel(shortcut, layout)
  ].join(' + ')
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isShortcut = (value: unknown): value is Shortcut =>
  isObject(value) &&
  typeof value.code === 'string' &&
  typeof value.mod === 'boolean' &&
  typeof value.alt === 'boolean' &&
  typeof value.shift === 'boolean'

export function parseShortcuts(stored: unknown): ShortcutBindings {
  const value = isObject(stored) ? stored : {}
  return Object.fromEntries(
    SHORTCUT_ACTIONS.map(action => {
      const entry = value[action]
      if (!isShortcut(entry)) return [action, DEFAULT_SHORTCUTS[action]]
      const { label } = entry
      return [
        action,
        {
          ...shortcut(entry.code, entry),
          ...(typeof label === 'string' && isKeyLabel(label) ? { label } : {})
        }
      ]
    })
  ) as Record<ShortcutAction, Shortcut>
}
