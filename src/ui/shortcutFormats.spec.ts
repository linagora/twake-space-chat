import { DEFAULT_SHORTCUTS, checkShortcut } from '@/domain/shortcuts'
import { FORMATS } from '@/ds/Composer/applyFormat'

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
