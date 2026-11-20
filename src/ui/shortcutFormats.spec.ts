import { DEFAULT_SHORTCUTS, checkShortcut } from '@/domain/shortcuts'
import { FORMATS } from '@/ds/Composer/applyFormat'

/*
 * No action of Settings › Shortcuts may take a format key of the composer
 * (Clément, 2026-11-20). The domain keeps its own list of them (it cannot
 * import the design system): a format added to the toolbar without that
 * list fails here. In ui/, the one layer that may import both.
 */
describe('the format keys of the composer', () => {
  it.each(FORMATS.map(({ format, shortcut }) => [format, shortcut] as const))(
    'refuses the key of %s as reserved',
    (_format, { code, alt, shift }) => {
      expect(
        checkShortcut(
          { code, mod: true, alt, shift },
          'openThread',
          DEFAULT_SHORTCUTS
        )
      ).toEqual({ ok: false, reason: 'reserved' })
    }
  )
})
