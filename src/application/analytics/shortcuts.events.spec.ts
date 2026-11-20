import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Settings › Shortcuts (Clément, 2026-11-20): every user action is an event
// of the catalogue, documented in docs/analytics.md
const read = (path: string): string =>
  readFileSync(join(__dirname, path), 'utf8')

describe('the events of the keyboard shortcuts', () => {
  const catalogue = read('events.ts')
  const docs = read('../../../docs/analytics.md')
  const rowOf = (name: string): string =>
    docs.split('\n').find(line => line.startsWith(`| \`${name}\``)) ?? ''

  it.each(['shortcut_used', 'shortcut_changed', 'shortcut_reset'])(
    '%s is in the catalogue and documented with the action it names',
    name => {
      expect(catalogue.includes(`name: '${name}'`)).toBe(true)
      expect(rowOf(name)).toContain('`action`')
    }
  )

  it('documents the Shortcuts section among the settings opened', () => {
    const settings =
      /name: 'settings_opened'[\s\S]*?what:([\s\S]*?)\n\s*input:/.exec(
        catalogue
      )?.[1] ?? ''

    expect(settings).toContain("'shortcuts'")
    expect(rowOf('settings_opened')).toContain('`shortcuts`')
  })
})
