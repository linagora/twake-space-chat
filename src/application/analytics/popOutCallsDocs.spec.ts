import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const read = (path: string): string =>
  readFileSync(join(__dirname, path), 'utf8')

// « Pop calls out into a window » of Settings › Personalization (Clément,
// 2026-11-25) is a display setting of the device: its change is
// `display_setting_changed` with `setting: 'pop_out_calls'`, in the
// catalogue and in docs/analytics.md, the contract ToM checks the events
// against.
describe('the analytics catalogue, the pop out of calls setting', () => {
  const event = (): string =>
    /\{\s*name: 'display_setting_changed'[^}]*\}/.exec(
      read('events.ts')
    )?.[0] ?? ''

  it('names pop_out_calls among the settings of display_setting_changed', () => {
    expect(event().includes("'pop_out_calls'")).toBe(true)
  })

  it('documents pop_out_calls in every row of display_setting_changed', () => {
    const rows = read('../../../docs/analytics.md')
      .split('\n')
      .filter(line => line.startsWith('| `display_setting_changed`'))

    expect(rows.length).toBeGreaterThan(0)
    expect(rows.every(row => row.includes('`pop_out_calls`'))).toBe(true)
  })
})
