import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const read = (path: string): string =>
  readFileSync(join(__dirname, path), 'utf8')

describe('the analytics catalogue, the Markdown preview setting', () => {
  const event = (): string =>
    /\{\s*name: 'display_setting_changed'[^}]*\}/.exec(
      read('events.ts')
    )?.[0] ?? ''

  it('names markdown_preview among the settings of display_setting_changed', () => {
    expect(event().includes("'markdown_preview'")).toBe(true)
  })

  it('documents markdown_preview in every row of display_setting_changed', () => {
    const rows = read('../../../docs/analytics.md')
      .split('\n')
      .filter(line => line.startsWith('| `display_setting_changed`'))

    expect(rows.length).toBeGreaterThan(0)
    expect(rows.every(row => row.includes('`markdown_preview`'))).toBe(true)
  })
})
