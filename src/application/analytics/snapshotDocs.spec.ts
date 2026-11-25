import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const read = (path: string): string =>
  readFileSync(join(__dirname, path), 'utf8')

const rowsOf = (name: string): string[] =>
  read('../../../docs/analytics.md')
    .split('\n')
    .filter(line => line.startsWith(`| \`${name}\``))

// Need of 2026-11-25 (Clément): the weekly snapshot of the options of a
// browser, the rage clicks and the kind of the room opened are events of the
// catalogue and of docs/analytics.md, the contract ToM checks the events
// against. Booleans: a failure must not print the whole catalogue.
describe('the analytics catalogue, the snapshot of the settings', () => {
  const FIELDS = [
    'themeMode',
    'language',
    'density',
    'roomOrder',
    'wallpaper',
    'seenStyle',
    'markdownPreview',
    'textSize',
    'highContrast',
    'grayscale',
    'bubbleAlign',
    'clock',
    'isAutoplay',
    'composerStyle',
    'autoTranslate',
    'browser',
    'os',
    'isInstalled',
    'isEmbedded',
    'accountCount'
  ]

  it('has settings_snapshot in the catalogue', () => {
    expect(read('events.ts').includes("name: 'settings_snapshot'")).toBe(true)
  })

  it.each(FIELDS)('documents the field %s of settings_snapshot', field => {
    const rows = rowsOf('settings_snapshot')

    expect(rows.length).toBe(1)
    expect(rows[0]?.includes(`\`${field}\``)).toBe(true)
  })
})

describe('the analytics catalogue, the rage clicks', () => {
  it('has ui_rage_clicked in the catalogue', () => {
    expect(read('events.ts').includes("name: 'ui_rage_clicked'")).toBe(true)
  })

  it.each(['target', 'view', 'count'])(
    'documents the field %s of ui_rage_clicked',
    field => {
      const rows = rowsOf('ui_rage_clicked')

      expect(rows.length).toBe(1)
      expect(rows[0]?.includes(`\`${field}\``)).toBe(true)
    }
  )
})

describe('the analytics catalogue, the kind of the room opened', () => {
  it('documents kind in the row of room_opened', () => {
    const rows = rowsOf('room_opened')

    expect(rows.length).toBe(1)
    expect(rows[0]?.includes('`kind`')).toBe(true)
  })
})
