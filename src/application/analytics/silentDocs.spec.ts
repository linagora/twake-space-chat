import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const read = (path: string): string =>
  readFileSync(join(__dirname, path), 'utf8')

// docs/analytics.md is the contract ToM checks the events against
describe('the analytics catalogue, sent without sound (#1185)', () => {
  it('documents the isSilent property of message_sent', () => {
    expect(read('events.ts')).toMatch(
      /name: 'message_sent'[\s\S]*?isSilent\??: boolean/
    )
    const row =
      read('../../../docs/analytics.md')
        .split('\n')
        .find(line => line.startsWith('| `message_sent`')) ?? ''
    expect(row).toContain('`isSilent`')
  })
})
