// Local design system: the platform the page runs on.

/**
 * A Mac (or an iPhone, an iPad): ⌘ is the modifier of the shortcuts there,
 * Ctrl elsewhere. Read once from the user agent.
 *
 * Used by: the formats of the Composer, Settings › Shortcuts and the keys
 * that read them (QuickSwitcher, useShortcutKeys, ShortcutsDialog).
 */
export const IS_MAC =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/.test(navigator.userAgent)
