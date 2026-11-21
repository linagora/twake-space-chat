// The keys the user may change in Settings › Shortcuts (Clément, 2026-11-20).
// Pure: the platform (`isMac`) comes from the caller.

/** What a shortcut does, in the order of the Settings. */
export type ShortcutAction =
  'openSpotchat' | 'previousRoom' | 'nextRoom' | 'openThread' | 'closeThread'

/**
 * A key combination: the physical key (`KeyboardEvent.code`, as the formats
 * of the composer read it, so a layout never moves it) with ⌘ on a Mac and
 * Ctrl elsewhere (`mod`), Alt (⌥) and Shift. `label` is what the key printed
 * when it was recorded (« Z » on an AZERTY keyboard for KeyW), shown where
 * the browser cannot say the layout; it never changes which key matches.
 */
export interface Shortcut {
  code: string
  mod: boolean
  alt: boolean
  shift: boolean
  label?: string
}

/**
 * What each physical key prints on the user's keyboard, by code (KeyQ → « a »
 * on AZERTY): `navigator.keyboard.getLayoutMap()` where the browser has it.
 */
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
  // Alt+Shift+T: the same place on QWERTY, AZERTY and QWERTZ (KeyW prints Z
  // on an AZERTY, and a default has no recorded label to say so), Shift as
  // the inverse of Open thread
  closeThread: shortcut('KeyT', { alt: true, shift: true })
}

/**
 * Keys of the browser bound to the character the key prints (⌘W closes the
 * tab on the key that prints W, wherever it sits): written by their US code,
 * compared through the layout when it is known (`isBrowserKey`). The editing
 * keys are among them: a binding there would take copy, paste, undo,
 * select-all, find or print from every field of the app (`preventDefault`).
 */
const BROWSER_KEYS: readonly Shortcut[] = [
  // Tab and window
  ...['KeyW', 'KeyT', 'KeyN', 'KeyQ', 'KeyR', 'KeyL'].map(code =>
    shortcut(code, { mod: true })
  ),
  shortcut('KeyT', { mod: true, shift: true }),
  shortcut('KeyN', { mod: true, shift: true }),
  // Editing, find, print, save, bookmark
  ...[
    ...['KeyA', 'KeyC', 'KeyV', 'KeyX', 'KeyZ', 'KeyY'],
    ...['KeyF', 'KeyP', 'KeyS', 'KeyD']
  ].map(code => shortcut(code, { mod: true })),
  // Redo on a Mac
  shortcut('KeyZ', { mod: true, shift: true })
]

/**
 * Keys of the browser and the app bound to the physical key, compared by
 * code. The formats repeat FORMATS of `ds/Composer/applyFormat.ts` (the
 * domain cannot import the design system): a new format there is added here.
 */
const APP_KEYS: readonly Shortcut[] = [
  // Tab prints no character: the browser binds the key
  shortcut('Tab', { mod: true }),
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

/**
 * Whether `candidate` is a key of the browser, by the Latin letter it
 * prints: the layout, else the character recorded at « Change » (a browser
 * without the layout), turned into the US code of that letter (« w » →
 * KeyW). Without either, or for a key that prints no Latin letter
 * (Cyrillic, Greek: kept by position, as before), by code.
 */
function isBrowserKey(candidate: Shortcut, layout?: KeyboardLayout): boolean {
  const printed = layout?.get(candidate.code) ?? candidate.label ?? ''
  const code = /^[a-z]$/i.test(printed)
    ? `Key${printed.toUpperCase()}`
    : candidate.code
  return BROWSER_KEYS.some(reserved =>
    sameShortcut(reserved, { ...candidate, code })
  )
}

/**
 * Whether `key` (`KeyboardEvent.key`) may be kept as the label of a shortcut:
 * one printable character, never a space, which would show blank (Ctrl +
 * Space keeps « Space »), never a word such as « Dead » or « Enter ».
 * Used by: ShortcutsSettings (recording), parseShortcuts.
 */
export const isKeyLabel = (key: string): boolean =>
  /^[^\p{C}\p{Z}\s]$/u.test(key)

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
    // On a Mac ⌘ or Ctrl, either one (Clément: Ctrl+K opens Spotchat there
    // too); the formats of the composer follow the same rule (formatOfKey of
    // ds/Composer/applyFormat.ts)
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
 * typing), never the key of another action of `bindings`. `layout` (when the
 * browser says it) finds the browser keys by the character they print.
 */
export function checkShortcut(
  candidate: Shortcut,
  action: ShortcutAction,
  bindings: ShortcutBindings,
  layout?: KeyboardLayout
): ShortcutCheck {
  // Reserved first: F6 has no modifier, yet it is the app's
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

/** What a US keyboard prints: K for KeyK, 7 for Digit7, « , » for Comma, else the code. */
const usLabel = (code: string): string =>
  KEY_LABELS[code] ?? code.replace(/^(Key|Digit)(.)$/, '$2')

/**
 * The key alone as the user's keyboard prints it: the layout of the browser,
 * else what the key printed when recorded, else the US print. A letter is a
 * capital, as on the key (« z » recorded without Shift shows « Z »), unless
 * its capital is more than one character (the German « ß » would read « SS »).
 */
function keyLabel(shortcut: Shortcut, layout?: KeyboardLayout): string {
  const printed = layout?.get(shortcut.code) ?? shortcut.label
  if (printed === undefined) return usLabel(shortcut.code)
  const capital = printed.toUpperCase()
  // One character in, one out (the label is one character): « ß » stays
  return capital.length === printed.length ? capital : printed
}

/**
 * The combination as the user reads it: « ⌘ + ⇧ + K », « Ctrl + Shift + K »;
 * with `layout`, the letter the user's keyboard prints (« Ctrl + Z » for
 * KeyW on AZERTY).
 */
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

/**
 * The keys kept on the device, read once where they come in: each action
 * gets a well-formed stored key or its default, and only the known actions.
 */
export function parseShortcuts(stored: unknown): ShortcutBindings {
  const value = isObject(stored) ? stored : {}
  return Object.fromEntries(
    SHORTCUT_ACTIONS.map(action => {
      const entry = value[action]
      if (!isShortcut(entry)) return [action, DEFAULT_SHORTCUTS[action]]
      // Typed a string by isShortcut, yet unchecked: read from the storage
      const { label } = entry
      return [
        action,
        {
          ...shortcut(entry.code, entry),
          // Anything else than one printable character: the US print shows
          ...(typeof label === 'string' && isKeyLabel(label) ? { label } : {})
        }
      ]
    })
  ) as Record<ShortcutAction, Shortcut>
}
