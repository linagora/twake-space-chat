import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const read = (path: string): string =>
  readFileSync(join(__dirname, path), 'utf8')

// docs/analytics.md is the contract ToM checks the events against
describe('the analytics catalogue, scheduled messages (#1185)', () => {
  it.each([
    'message_scheduled',
    'message_schedule_failed',
    'scheduled_message_cancelled',
    'scheduled_message_sent_now',
    'scheduled_message_edited',
    'scheduled_message_rescheduled'
  ])('has %s in the catalogue and in docs/analytics.md', name => {
    // A boolean: a failure must not print the whole catalogue
    expect(read('events.ts').includes(`name: '${name}'`)).toBe(true)
    const row = read('../../../docs/analytics.md')
      .split('\n')
      .find(line => line.startsWith(`| \`${name}\``))
    expect(row).toBeDefined()
  })

  it('carries no text of the message in any of them', () => {
    const events = [
      ...read('events.ts').matchAll(
        /\{\s*name: '(?:message_schedule[a-z_]*|scheduled_message_[a-z_]+)'[^}]*\}/g
      )
    ].map(match => match[0])

    expect(events).toHaveLength(6)
    expect(
      events.filter(event => /\b(text|body|content)\b/.test(event))
    ).toEqual([])
  })
})
