// The keys the user may change in Settings › Shortcuts (Clément, 2026-11-20).
// Pure: the platform (`isMac`) comes from the caller.

/** What a shortcut does, in the order of the Settings. */
export type ShortcutAction =
  'openSpotchat' | 'previousRoom' | 'nextRoom' | 'openThread' | 'closeThread'

/**
 * A key combination: the physical key (`KeyboardEvent.code`, as the formats
 * of the composer read it, so a layout never moves it) with ⌘ on a Mac and
 * Ctrl elsewhere (`mod`), Alt (⌥) and Shift.
 */
export interface Shortcut {
  code: string
  mod: boolean
  alt: boolean
  shift: boolean
}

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
  closeThread: shortcut('KeyW', { alt: true })
}

/**
 * Keys the browser or the app already use. The formats repeat FORMATS of
 * `ds/Composer/applyFormat.ts` (the domain cannot import the design system):
 * a new format there is added here.
 */
const RESERVED: readonly Shortcut[] = [
  // The browser
  ...['KeyW', 'KeyT', 'KeyN', 'KeyQ', 'KeyR', 'KeyL', 'Tab'].map(code =>
    shortcut(code, { mod: true })
  ),
  shortcut('KeyT', { mod: true, shift: true }),
  shortcut('KeyN', { mod: true, shift: true }),
  // The formats of the composer
  ...['KeyB', 'KeyI', 'KeyU'].map(code => shortcut(code, { mod: true })),
  ...['KeyX', 'KeyU', 'Digit7', 'Digit8', 'Digit9', 'KeyC'].map(code =>
    shortcut(code, { mod: true, shift: true })
  ),
  shortcut('KeyC', { mod: true, alt: true, shift: true }),
  // Send in the composer, the move between the areas of the screen (D379)
  shortcut('Enter', { mod: true }),
  shortcut('F6'),
  shortcut('F6', { shift: true })
]

const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph'])

/** The same combination. Used by: ShortcutsSettings (« Reset » or not). */
export const sameShortcut = (a: Shortcut, b: Shortcut): boolean =>
  a.code === b.code && a.mod === b.mod && a.alt === b.alt && a.shift === b.shift

/**
 * The combination a keydown makes, or null while it is no combination yet:
 * a modifier alone, or AltGr (Ctrl+Alt on Windows), which writes a character.
 * On a Mac ⌘ and Ctrl are both `mod`; elsewhere Ctrl only (⊞ is none).
 */
export function shortcutOf(
  event: KeyboardEvent,
  isMac: boolean
): Shortcut | null {
  if (MODIFIER_KEYS.has(event.key) || event.getModifierState('AltGraph'))
    return null
  return {
    code: event.code,
    // On a Mac ⌘ or Ctrl, either one (Clément: Ctrl+K opens Spotchat there too)
    mod: isMac ? event.metaKey || event.ctrlKey : event.ctrlKey,
    alt: event.altKey,
    shift: event.shiftKey
  }
}

/** True when `event` is exactly `expected`, with no modifier more. */
export function matchesShortcut(
  expected: Shortcut,
  event: KeyboardEvent,
  isMac: boolean
): boolean {
  const pressed = shortcutOf(event, isMac)
  // ⊞ off a Mac is no modifier of the app
  const hasOtherModifier = !isMac && event.metaKey
  return (
    pressed !== null && !hasOtherModifier && sameShortcut(pressed, expected)
  )
}

/**
 * Whether `candidate` may become the key of `action`: never a key of the
 * browser or the app, never a key without Ctrl or Alt (it would fire while
 * typing), never the key of another action of `bindings`.
 */
export function checkShortcut(
  candidate: Shortcut,
  action: ShortcutAction,
  bindings: ShortcutBindings
): ShortcutCheck {
  // Reserved first: F6 has no modifier, yet it is the app's
  if (RESERVED.some(reserved => sameShortcut(reserved, candidate)))
    return { ok: false, reason: 'reserved' }
  if (!candidate.mod && !candidate.alt)
    return { ok: false, reason: 'no_modifier' }
  const takenBy = SHORTCUT_ACTIONS.find(
    other => other !== action && sameShortcut(bindings[other], candidate)
  )
  return takenBy ? { ok: false, reason: 'taken', takenBy } : { ok: true }
}

/**
 * What a US keyboard prints on the keys whose code is no word to read
 * (Comma, Period…). Space, Enter, Backspace, Tab and the F-keys read as
 * their code.
 */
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

// ponytail: the US print, whatever the layout; navigator.keyboard.getLayoutMap
// (Chromium only) would show the user's own, add it if AZERTY users ask
/** The key alone: K for KeyK, 7 for Digit7, « , » for Comma, else the code. */
const keyLabel = (code: string): string =>
  KEY_LABELS[code] ?? code.replace(/^(Key|Digit)(.)$/, '$2')

/** The combination as the user reads it: « ⌘ + ⇧ + K », « Ctrl + Shift + K ». */
export function formatShortcut(shortcut: Shortcut, isMac: boolean): string {
  return [
    ...(shortcut.mod ? [isMac ? '⌘' : 'Ctrl'] : []),
    ...(shortcut.alt ? [isMac ? '⌥' : 'Alt'] : []),
    ...(shortcut.shift ? [isMac ? '⇧' : 'Shift'] : []),
    keyLabel(shortcut.code)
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

/**
 * The keys kept on the device, read once where they come in: each action
 * gets a well-formed stored key or its default, and only the known actions.
 */
export function parseShortcuts(stored: unknown): ShortcutBindings {
  const value = isObject(stored) ? stored : {}
  return Object.fromEntries(
    SHORTCUT_ACTIONS.map(action => {
      const entry = value[action]
      return [
        action,
        isShortcut(entry)
          ? shortcut(entry.code, entry)
          : DEFAULT_SHORTCUTS[action]
      ]
    })
  ) as Record<ShortcutAction, Shortcut>
}
