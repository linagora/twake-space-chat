import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// D944: every action on the bot accounts is an event of the catalogue,
// documented in docs/analytics.md
const read = (path: string): string =>
  readFileSync(join(__dirname, path), 'utf8')

describe('the events of the bot accounts', () => {
  const catalogue = read('events.ts')
  const docs = read('../../../docs/analytics.md')
  const rowOf = (name: string): string =>
    docs.split('\n').find(line => line.startsWith(`| \`${name}\``)) ?? ''

  it.each([
    ['bot_created', ['input']],
    ['bot_renamed', ['input']],
    ['bot_agent_token_issued', ['input']],
    ['bot_suspended', ['input']],
    ['bot_removed', ['input']],
    ['bot_token_copied', ['what', 'input']],
    ['bot_failed', ['action', 'errorCode']]
  ])(
    '%s is in the catalogue and documented with its fields',
    (name, fields) => {
      expect(catalogue.includes(`name: '${name}'`)).toBe(true)
      const row = rowOf(name)
      expect(row).not.toBe('')
      expect(fields.filter(field => !row.includes(`\`${field}\``))).toEqual([])
    }
  )

  it('documents the Bots section among the settings opened', () => {
    const settings =
      /name: 'settings_opened'[\s\S]*?what:([\s\S]*?)\n\s*input:/.exec(
        catalogue
      )?.[1] ?? ''

    expect(settings).toContain("'bots'")
    expect(rowOf('settings_opened')).toContain('`bots`')
  })
})
