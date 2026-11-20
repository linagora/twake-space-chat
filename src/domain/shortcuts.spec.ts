/** @jest-environment jsdom */
import {
  DEFAULT_SHORTCUTS,
  SHORTCUT_ACTIONS,
  checkShortcut,
  formatShortcut,
  matchesShortcut,
  parseShortcuts,
  shortcutOf,
  type Shortcut,
  type ShortcutAction
} from './shortcuts'

/*
 * Settings › Shortcuts (Clément, 2026-11-20): the user sets their own keys
 * for Spotchat, the previous and next channel, opening and closing a thread.
 * A key is the physical key (`KeyboardEvent.code`, as the formats of the
 * composer) with ⌘ on a Mac (Ctrl counts as ⌘ there), Ctrl elsewhere (`mod`),
 * Alt and Shift.
 */

const key = (
  code: string,
  mods: Partial<Omit<Shortcut, 'code'>> = {}
): Shortcut => ({ code, mod: false, alt: false, shift: false, ...mods })

/** A key pressed, as the browser reports it. */
const press = (init: KeyboardEventInit): KeyboardEvent =>
  new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })

const MOD_K = key('KeyK', { mod: true })
const ALT_UP = key('ArrowUp', { alt: true })

describe('the actions and their default keys', () => {
  it('lists the five actions in the order of the Settings', () => {
    expect(SHORTCUT_ACTIONS).toEqual([
      'openSpotchat',
      'previousRoom',
      'nextRoom',
      'openThread',
      'closeThread'
    ])
  })

  it.each<[ShortcutAction, Shortcut]>([
    ['openSpotchat', MOD_K],
    ['previousRoom', ALT_UP],
    ['nextRoom', key('ArrowDown', { alt: true })],
    ['openThread', key('KeyT', { alt: true })],
    // Alt+W was the default: the key of « close » on the browser of a Mac
    // (review of PR #1392)
    ['closeThread', key('KeyT', { alt: true, shift: true })]
  ])('gives %s its key until the user changes it', (action, expected) => {
    expect(DEFAULT_SHORTCUTS[action]).toEqual(expected)
  })
})

describe('shortcutOf, the key the user pressed', () => {
  it.each<[string, KeyboardEventInit, boolean, Shortcut]>([
    ['⌘K on a Mac', { key: 'k', code: 'KeyK', metaKey: true }, true, MOD_K],
    [
      'Ctrl+K elsewhere',
      { key: 'k', code: 'KeyK', ctrlKey: true },
      false,
      MOD_K
    ],
    [
      '⌥⇧T on a Mac',
      { key: 'T', code: 'KeyT', altKey: true, shiftKey: true },
      true,
      key('KeyT', { alt: true, shift: true })
    ],
    [
      'Alt+↑ elsewhere',
      { key: 'ArrowUp', code: 'ArrowUp', altKey: true },
      false,
      ALT_UP
    ],
    // The physical key, whatever letter the layout writes there
    [
      'the key under Q on an AZERTY',
      { key: 'a', code: 'KeyQ', ctrlKey: true },
      false,
      key('KeyQ', { mod: true })
    ]
  ])('reads %s', (_name, init, isMac, expected) => {
    expect(shortcutOf(press(init), isMac)).toEqual(expected)
  })

  it.each<[string, KeyboardEventInit]>([
    ['Shift', { key: 'Shift', code: 'ShiftLeft', shiftKey: true }],
    ['Control', { key: 'Control', code: 'ControlLeft', ctrlKey: true }],
    ['Alt', { key: 'Alt', code: 'AltLeft', altKey: true }],
    ['Meta', { key: 'Meta', code: 'MetaLeft', metaKey: true }],
    ['AltGraph', { key: 'AltGraph', code: 'AltRight' }]
  ])('waits for a real key while %s alone is held', (_name, init) => {
    expect(shortcutOf(press(init), false)).toBeNull()
    expect(shortcutOf(press(init), true)).toBeNull()
  })

  it('ignores AltGr, which Windows reports as Ctrl+Alt: it writes a character', () => {
    const altGrE = press({
      key: '€',
      code: 'KeyE',
      ctrlKey: true,
      altKey: true,
      modifierAltGraph: true
    })

    expect(shortcutOf(altGrE, false)).toBeNull()
  })

  // On a Mac, Ctrl counts as ⌘ for every shortcut (Clément, 2026-11-20)
  it.each<[string, KeyboardEventInit]>([
    ['Ctrl+K', { key: 'k', code: 'KeyK', ctrlKey: true }],
    ['⌘K', { key: 'k', code: 'KeyK', metaKey: true }],
    ['⌘+Ctrl+K', { key: 'k', code: 'KeyK', metaKey: true, ctrlKey: true }]
  ])('reads %s on a Mac as ⌘K', (_name, init) => {
    expect(shortcutOf(press(init), true)).toEqual(MOD_K)
  })

  it('never takes ⊞ (Meta) for Ctrl off a Mac', () => {
    const metaK = press({ key: 'k', code: 'KeyK', metaKey: true })

    expect(shortcutOf(metaK, false)?.mod ?? false).toBe(false)
  })
})

describe('matchesShortcut, the key of an action pressed', () => {
  it.each<[string, Shortcut, KeyboardEventInit, boolean, boolean]>([
    ['⌘K on a Mac', MOD_K, { code: 'KeyK', metaKey: true }, true, true],
    ['Ctrl+K elsewhere', MOD_K, { code: 'KeyK', ctrlKey: true }, false, true],
    // On a Mac, Ctrl counts as ⌘ (Clément, 2026-11-20)
    ['Ctrl+K on a Mac', MOD_K, { code: 'KeyK', ctrlKey: true }, true, true],
    [
      '⌘+Ctrl+K on a Mac',
      MOD_K,
      { code: 'KeyK', metaKey: true, ctrlKey: true },
      true,
      true
    ],
    ['⊞K off a Mac', MOD_K, { code: 'KeyK', metaKey: true }, false, false],
    ['another key', MOD_K, { code: 'KeyJ', ctrlKey: true }, false, false],
    ['K alone', MOD_K, { code: 'KeyK' }, false, false],
    [
      'Ctrl+Shift+K, one modifier too many',
      MOD_K,
      { code: 'KeyK', ctrlKey: true, shiftKey: true },
      false,
      false
    ],
    [
      'Ctrl+Alt+K, one modifier too many',
      MOD_K,
      { code: 'KeyK', ctrlKey: true, altKey: true },
      false,
      false
    ],
    ['Alt+↑', ALT_UP, { code: 'ArrowUp', altKey: true }, false, true],
    ['⌥↑ on a Mac', ALT_UP, { code: 'ArrowUp', altKey: true }, true, true],
    ['↑ alone', ALT_UP, { code: 'ArrowUp' }, false, false],
    [
      'Alt+Shift+↑',
      ALT_UP,
      { code: 'ArrowUp', altKey: true, shiftKey: true },
      false,
      false
    ],
    [
      'Alt+Ctrl+↑',
      ALT_UP,
      { code: 'ArrowUp', altKey: true, ctrlKey: true },
      false,
      false
    ],
    // Ctrl is ⌘ on a Mac: Ctrl+⌥+↑ is ⌘⌥↑, one modifier too many
    [
      'Ctrl+⌥+↑ on a Mac',
      ALT_UP,
      { code: 'ArrowUp', altKey: true, ctrlKey: true },
      true,
      false
    ],
    [
      '⊞+Alt+↑ off a Mac',
      ALT_UP,
      { code: 'ArrowUp', altKey: true, metaKey: true },
      false,
      false
    ],
    [
      'Alt+Shift+T for Alt+Shift+T',
      key('KeyT', { alt: true, shift: true }),
      { code: 'KeyT', altKey: true, shiftKey: true },
      false,
      true
    ]
  ])('%s', (_name, shortcut, init, isMac, expected) => {
    expect(matchesShortcut(shortcut, press(init), isMac)).toBe(expected)
  })
})

describe('checkShortcut, a new key for an action', () => {
  it.each<[string, Shortcut]>([
    ['a letter alone', key('KeyK')],
    ['Shift and a letter', key('KeyK', { shift: true })],
    ['an arrow alone', key('ArrowDown')]
  ])('refuses %s: it would fire while typing', (_name, shortcut) => {
    expect(checkShortcut(shortcut, 'nextRoom', DEFAULT_SHORTCUTS)).toEqual({
      ok: false,
      reason: 'no_modifier'
    })
  })

  it.each<[string, Shortcut]>([
    // The browser's own
    ['Mod+W', key('KeyW', { mod: true })],
    ['Mod+T', key('KeyT', { mod: true })],
    ['Mod+N', key('KeyN', { mod: true })],
    ['Mod+Q', key('KeyQ', { mod: true })],
    ['Mod+R', key('KeyR', { mod: true })],
    ['Mod+L', key('KeyL', { mod: true })],
    ['Mod+Tab', key('Tab', { mod: true })],
    ['Mod+Shift+T', key('KeyT', { mod: true, shift: true })],
    ['Mod+Shift+N', key('KeyN', { mod: true, shift: true })],
    // Editing, printing, saving, finding (review of PR #1392)
    ['Mod+A (select all)', key('KeyA', { mod: true })],
    ['Mod+C (copy)', key('KeyC', { mod: true })],
    ['Mod+V (paste)', key('KeyV', { mod: true })],
    ['Mod+X (cut)', key('KeyX', { mod: true })],
    ['Mod+Z (undo)', key('KeyZ', { mod: true })],
    ['Mod+Shift+Z (redo)', key('KeyZ', { mod: true, shift: true })],
    ['Mod+Y (redo)', key('KeyY', { mod: true })],
    ['Mod+F (find)', key('KeyF', { mod: true })],
    ['Mod+P (print)', key('KeyP', { mod: true })],
    ['Mod+S (save)', key('KeyS', { mod: true })],
    ['Mod+D (bookmark)', key('KeyD', { mod: true })],
    // The formats of the composer
    ['Mod+B (bold)', key('KeyB', { mod: true })],
    ['Mod+I (italic)', key('KeyI', { mod: true })],
    ['Mod+U (underline)', key('KeyU', { mod: true })],
    ['Mod+Shift+X (strike)', key('KeyX', { mod: true, shift: true })],
    ['Mod+Shift+U (link)', key('KeyU', { mod: true, shift: true })],
    ['Mod+Shift+7 (ordered list)', key('Digit7', { mod: true, shift: true })],
    ['Mod+Shift+8 (bullet list)', key('Digit8', { mod: true, shift: true })],
    ['Mod+Shift+9 (quote)', key('Digit9', { mod: true, shift: true })],
    ['Mod+Shift+C (code)', key('KeyC', { mod: true, shift: true })],
    [
      'Mod+Alt+Shift+C (code block)',
      key('KeyC', { mod: true, alt: true, shift: true })
    ],
    // Send in the composer
    ['Mod+Enter', key('Enter', { mod: true })]
  ])(
    'refuses %s: the browser or the app already uses it',
    (_name, shortcut) => {
      expect(checkShortcut(shortcut, 'nextRoom', DEFAULT_SHORTCUTS)).toEqual({
        ok: false,
        reason: 'reserved'
      })
    }
  )

  // Reserved, and with no modifier either: which reason is said is not decided
  it.each<[string, Shortcut]>([
    ['F6', key('F6')],
    ['Shift+F6', key('F6', { shift: true })]
  ])(
    'refuses %s, the move between the areas of the screen',
    (_name, shortcut) => {
      expect(checkShortcut(shortcut, 'nextRoom', DEFAULT_SHORTCUTS).ok).toBe(
        false
      )
    }
  )

  it.each<[string, Shortcut]>([
    ['Mod+Shift+K', key('KeyK', { mod: true, shift: true })],
    ['Mod+Shift+P', key('KeyP', { mod: true, shift: true })],
    ['Alt+B: Alt is not ⌘', key('KeyB', { alt: true })],
    [
      'Mod+Alt+C: the code block needs Shift too',
      key('KeyC', { mod: true, alt: true })
    ],
    ['Alt+N', key('KeyN', { alt: true })],
    ['Alt+Shift+↓', key('ArrowDown', { alt: true, shift: true })]
  ])('accepts %s, free for the user', (_name, shortcut) => {
    expect(checkShortcut(shortcut, 'nextRoom', DEFAULT_SHORTCUTS)).toEqual({
      ok: true
    })
  })

  it('refuses the key of another action, and names it', () => {
    expect(checkShortcut(ALT_UP, 'nextRoom', DEFAULT_SHORTCUTS)).toEqual({
      ok: false,
      reason: 'taken',
      takenBy: 'previousRoom'
    })
    expect(checkShortcut(MOD_K, 'closeThread', DEFAULT_SHORTCUTS)).toEqual({
      ok: false,
      reason: 'taken',
      takenBy: 'openSpotchat'
    })
  })

  it('accepts the key the action already has', () => {
    expect(
      checkShortcut(
        key('ArrowDown', { alt: true }),
        'nextRoom',
        DEFAULT_SHORTCUTS
      )
    ).toEqual({ ok: true })
  })

  it('reads the keys the user chose, not the defaults', () => {
    const chosen = {
      ...DEFAULT_SHORTCUTS,
      previousRoom: key('KeyP', { alt: true })
    }

    // Alt+↑ is free once « previous » moved away
    expect(checkShortcut(ALT_UP, 'nextRoom', chosen)).toEqual({ ok: true })
    expect(
      checkShortcut(key('KeyP', { alt: true }), 'nextRoom', chosen)
    ).toEqual({
      ok: false,
      reason: 'taken',
      takenBy: 'previousRoom'
    })
  })
})

describe('formatShortcut, the key as the user reads it', () => {
  it.each<[Shortcut, string, string]>([
    [MOD_K, '⌘ + K', 'Ctrl + K'],
    [ALT_UP, '⌥ + ↑', 'Alt + ↑'],
    [key('ArrowDown', { alt: true }), '⌥ + ↓', 'Alt + ↓'],
    [key('ArrowLeft', { alt: true }), '⌥ + ←', 'Alt + ←'],
    [key('ArrowRight', { alt: true }), '⌥ + →', 'Alt + →'],
    [key('KeyT', { alt: true, shift: true }), '⌥ + ⇧ + T', 'Alt + Shift + T'],
    // Order: mod, alt, shift, then the key
    [
      key('KeyC', { mod: true, alt: true, shift: true }),
      '⌘ + ⌥ + ⇧ + C',
      'Ctrl + Alt + Shift + C'
    ],
    [
      key('Digit7', { mod: true, shift: true }),
      '⌘ + ⇧ + 7',
      'Ctrl + Shift + 7'
    ],
    // Any other key: its code as is
    [key('F6', { shift: true }), '⇧ + F6', 'Shift + F6'],
    [key('Enter', { mod: true }), '⌘ + Enter', 'Ctrl + Enter']
  ])(
    'writes %j as « %s » on a Mac, « %s » elsewhere',
    (shortcut, mac, other) => {
      expect(formatShortcut(shortcut, true)).toBe(mac)
      expect(formatShortcut(shortcut, false)).toBe(other)
    }
  )

  // Visual audit (2026-11-20): a key is written as it is printed on the
  // keyboard, never as its code (« Comma »)
  it.each<[string, string, string]>([
    ['Comma', '⌥ + ,', 'Alt + ,'],
    ['Period', '⌥ + .', 'Alt + .'],
    ['Slash', '⌥ + /', 'Alt + /'],
    ['BracketLeft', '⌥ + [', 'Alt + ['],
    ['Space', '⌥ + Space', 'Alt + Space'],
    ['Enter', '⌥ + Enter', 'Alt + Enter'],
    ['Escape', '⌥ + Esc', 'Alt + Esc']
  ])(
    'writes the key %s as « %s » on a Mac, « %s » elsewhere',
    (code, mac, other) => {
      const shortcut = key(code, { alt: true })
      expect(formatShortcut(shortcut, true)).toBe(mac)
      expect(formatShortcut(shortcut, false)).toBe(other)
    }
  )
})

describe('parseShortcuts, the keys kept on the device', () => {
  const N = key('KeyN', { alt: true })

  it.each<[string, unknown]>([
    ['nothing stored', null],
    ['undefined', undefined],
    ['a string', 'Alt+N'],
    ['a number', 3],
    ['a list', [N]]
  ])('gives the defaults for %s', (_name, stored) => {
    expect(parseShortcuts(stored)).toEqual(DEFAULT_SHORTCUTS)
  })

  it('keeps a key the user chose, the other actions on their defaults', () => {
    expect(parseShortcuts({ nextRoom: N })).toEqual({
      ...DEFAULT_SHORTCUTS,
      nextRoom: N
    })
  })

  it.each<[string, unknown]>([
    ['not an object', 'KeyN'],
    ['null', null],
    ['a code that is no string', { ...N, code: 78 }],
    ['a modifier that is no boolean', { ...N, alt: 'yes' }],
    ['a missing modifier', { code: 'KeyN', mod: false, alt: true }]
  ])('falls back to the default of the action for %s', (_name, entry) => {
    expect(
      parseShortcuts({
        nextRoom: entry,
        closeThread: key('KeyQ', { alt: true })
      })
    ).toEqual({
      ...DEFAULT_SHORTCUTS,
      closeThread: key('KeyQ', { alt: true })
    })
  })

  it('drops an action the app does not know, and gives exactly the five', () => {
    const parsed = parseShortcuts({ deleteEverything: N, nextRoom: N })

    expect(Object.keys(parsed).sort()).toEqual([...SHORTCUT_ACTIONS].sort())
    expect(parsed.nextRoom).toEqual(N)
  })
})

/*
 * Keys as printed on the user's keyboard (Clément, 2026-11-20): the label of
 * a key is the character the user's layout puts on that physical key
 * (`navigator.keyboard.getLayoutMap()`, Chromium), else the character
 * recorded at « Change » time (`label`), else the US print of today.
 * Letters show uppercase.
 */
const AZERTY: ReadonlyMap<string, string> = new Map([
  ['KeyQ', 'a'],
  ['KeyA', 'q'],
  ['KeyZ', 'w'],
  ['KeyW', 'z'],
  ['KeyM', ','],
  ['Semicolon', 'm'],
  ['Comma', ';'],
  ['KeyK', 'k'],
  ['KeyT', 't'],
  ['KeyB', 'b'],
  ['KeyC', 'c']
])
const MOD_Q = key('KeyQ', { mod: true })

describe('formatShortcut on the layout of the user', () => {
  it('writes the letter the layout prints on the key, uppercase', () => {
    expect(formatShortcut(MOD_Q, true, AZERTY)).toBe('⌘ + A')
    expect(formatShortcut(MOD_Q, false, AZERTY)).toBe('Ctrl + A')
  })

  it('writes the character recorded at « Change » when there is no layout', () => {
    const recorded = { ...MOD_Q, label: 'a' }

    expect(formatShortcut(recorded, true)).toBe('⌘ + A')
    expect(formatShortcut(recorded, false)).toBe('Ctrl + A')
  })

  it('writes the US print with neither a layout nor a recorded character', () => {
    expect(formatShortcut(MOD_Q, true)).toBe('⌘ + Q')
    expect(formatShortcut(MOD_Q, false)).toBe('Ctrl + Q')
  })

  it('takes the layout over the recorded character', () => {
    // Recorded on another keyboard, read on this one
    expect(formatShortcut({ ...MOD_Q, label: 'q' }, false, AZERTY)).toBe(
      'Ctrl + A'
    )
  })

  it('takes the recorded character when the layout has no entry for the key', () => {
    const noQ: ReadonlyMap<string, string> = new Map([['KeyA', 'q']])

    expect(formatShortcut({ ...MOD_Q, label: 'a' }, false, noQ)).toBe(
      'Ctrl + A'
    )
  })

  // « ß ».toUpperCase() is « SS »: two keys to read where there is one
  it('writes the German ß as ß, from the layout or as recorded', () => {
    const german: ReadonlyMap<string, string> = new Map([['Minus', 'ß']])
    const minus = key('Minus', { alt: true })

    expect(formatShortcut(minus, false, german)).toBe('Alt + ß')
    expect(formatShortcut({ ...minus, label: 'ß' }, false)).toBe('Alt + ß')
  })

  it('writes the character the layout prints on a sign key', () => {
    expect(formatShortcut(key('Comma', { alt: true }), false, AZERTY)).toBe(
      'Alt + ;'
    )
  })

  it.each<[string, string]>([
    ['ArrowUp', 'Alt + ↑'],
    ['ArrowDown', 'Alt + ↓'],
    ['Period', 'Alt + .'],
    ['Space', 'Alt + Space'],
    ['Enter', 'Alt + Enter'],
    ['Escape', 'Alt + Esc'],
    ['F6', 'Alt + F6']
  ])(
    'keeps the label of today for %s, which the layout does not list',
    (code, expected) => {
      expect(formatShortcut(key(code, { alt: true }), false, AZERTY)).toBe(
        expected
      )
    }
  )
})

describe('checkShortcut on the layout of the user', () => {
  // Browsers bind ⌘W, ⌘Q… to the character, not to the position
  it.each<[string, Shortcut]>([
    ['the key that prints Q', key('KeyA', { mod: true })],
    ['the key that prints W', key('KeyZ', { mod: true })],
    // Editing keys, by their character too (review of PR #1392)
    ['the key that prints A (select all)', MOD_Q],
    ['the key that prints Z (undo)', key('KeyW', { mod: true })]
  ])('refuses %s on an AZERTY: the browser takes it', (_name, shortcut) => {
    expect(
      checkShortcut(shortcut, 'nextRoom', DEFAULT_SHORTCUTS, AZERTY)
    ).toEqual({ ok: false, reason: 'reserved' })
  })

  // A layout where the keys of the browser and of editing print free letters,
  // and free keys print theirs
  const ELSEWHERE: ReadonlyMap<string, string> = new Map([
    ['KeyT', 'g'],
    ['KeyS', 'o'],
    ['KeyH', 'd']
  ])

  it.each<[string, string]>([
    ['the key of Mod+T (new tab) where it prints G', 'KeyT'],
    ['the key of Mod+S (save) where it prints O', 'KeyS']
  ])('accepts %s: the browser follows the character', (_name, code) => {
    expect(
      checkShortcut(
        key(code, { mod: true }),
        'nextRoom',
        DEFAULT_SHORTCUTS,
        ELSEWHERE
      )
    ).toEqual({ ok: true })
  })

  it('refuses a free position where it prints D (bookmark)', () => {
    expect(
      checkShortcut(
        key('KeyH', { mod: true }),
        'nextRoom',
        DEFAULT_SHORTCUTS,
        ELSEWHERE
      )
    ).toEqual({ ok: false, reason: 'reserved' })
  })

  it('keeps the rule of the position without a layout', () => {
    expect(checkShortcut(MOD_Q, 'nextRoom', DEFAULT_SHORTCUTS)).toEqual({
      ok: false,
      reason: 'reserved'
    })
    expect(
      checkShortcut(key('KeyT', { mod: true }), 'nextRoom', DEFAULT_SHORTCUTS)
    ).toEqual({ ok: false, reason: 'reserved' })
    expect(
      checkShortcut(key('KeyH', { mod: true }), 'nextRoom', DEFAULT_SHORTCUTS)
    ).toEqual({ ok: true })
  })

  // Firefox, Safari: no layout, the character recorded at « Change » says it
  it('accepts the key of Mod+T recorded as « g » without a layout: the browser follows the character', () => {
    expect(
      checkShortcut(
        key('KeyT', { mod: true, label: 'g' }),
        'nextRoom',
        DEFAULT_SHORTCUTS
      )
    ).toEqual({ ok: true })
  })

  it('refuses the key under Q recorded as « a » without a layout: select all', () => {
    expect(
      checkShortcut({ ...MOD_Q, label: 'a' }, 'nextRoom', DEFAULT_SHORTCUTS)
    ).toEqual({ ok: false, reason: 'reserved' })
  })

  it('refuses the key under Q recorded as « q » without a layout: the ⌘Q of the browser', () => {
    expect(
      checkShortcut({ ...MOD_Q, label: 'q' }, 'nextRoom', DEFAULT_SHORTCUTS)
    ).toEqual({ ok: false, reason: 'reserved' })
  })

  it('refuses the key under W where it prints no Latin letter: kept by position', () => {
    const russian: ReadonlyMap<string, string> = new Map([['KeyW', 'ц']])

    expect(
      checkShortcut(
        key('KeyW', { mod: true }),
        'nextRoom',
        DEFAULT_SHORTCUTS,
        russian
      )
    ).toEqual({ ok: false, reason: 'reserved' })
  })

  it.each<[string, Shortcut]>([
    ['Mod+Tab', key('Tab', { mod: true })],
    ['Mod+Enter', key('Enter', { mod: true })]
  ])('still refuses %s, a key the layout does not list', (_name, shortcut) => {
    expect(
      checkShortcut(shortcut, 'nextRoom', DEFAULT_SHORTCUTS, AZERTY)
    ).toEqual({ ok: false, reason: 'reserved' })
  })

  it('still refuses Mod+Shift+T, which prints T on an AZERTY too', () => {
    expect(
      checkShortcut(
        key('KeyT', { mod: true, shift: true }),
        'nextRoom',
        DEFAULT_SHORTCUTS,
        AZERTY
      )
    ).toEqual({ ok: false, reason: 'reserved' })
  })

  // The composer matches its formats by position (applyFormat.ts)
  it('refuses the keys of the formats by position, whatever the layout prints there', () => {
    const elsewhere: ReadonlyMap<string, string> = new Map([
      ['KeyB', 'x'],
      ['KeyC', 'j']
    ])

    expect(
      checkShortcut(
        key('KeyB', { mod: true }),
        'nextRoom',
        DEFAULT_SHORTCUTS,
        elsewhere
      )
    ).toEqual({ ok: false, reason: 'reserved' })
    expect(
      checkShortcut(
        key('KeyC', { mod: true, shift: true }),
        'nextRoom',
        DEFAULT_SHORTCUTS,
        elsewhere
      )
    ).toEqual({ ok: false, reason: 'reserved' })
  })
})

describe('parseShortcuts and the character recorded at « Change »', () => {
  const MOD_Q_A = { ...MOD_Q, label: 'a' }

  it('keeps a recorded character', () => {
    expect(parseShortcuts({ openSpotchat: MOD_Q_A }).openSpotchat).toEqual(
      MOD_Q_A
    )
  })

  it.each<[string, unknown]>([
    ['a number', 7],
    ['null', null],
    ['an object', { char: 'a' }],
    ['a list', ['a']],
    // It would show blank, or as a word
    ['a space', ' '],
    ['two characters', 'ab'],
    ['a zero-width space', '​']
  ])(
    'drops a recorded character that is %s, and keeps the key',
    (_name, label) => {
      const parsed = parseShortcuts({ openSpotchat: { ...MOD_Q, label } })

      expect(parsed.openSpotchat.code).toBe('KeyQ')
      expect(parsed.openSpotchat.mod).toBe(true)
      expect(parsed.openSpotchat.label).toBeUndefined()
    }
  )
})
