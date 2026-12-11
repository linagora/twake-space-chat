import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// An e-mail shared in Chat from Twake Mail (contract C4): the catalogue and
// docs/analytics.md name each event and its fields (events.spec.ts fails on
// any event missing from the docs; this pins the three of the share).
const read = (path: string): string =>
  readFileSync(join(__dirname, path), 'utf8')

describe('the analytics of the share of an e-mail', () => {
  const catalogue = read('events.ts')
  const docs = read('../../../docs/analytics.md')

  it.each([
    ['mail_shared', ['roomId', 'hasComment', 'input']],
    ['mail_share_failed', ['errorCode']],
    ['mail_share_cancelled', ['input']]
  ])('names %s in the catalogue and documents its fields', (name, fields) => {
    const row = docs.split('\n').find(line => line.includes(`\`${name}\``))

    expect(catalogue).toContain(`name: '${name}'`)
    expect(row).toBeDefined()
    expect(fields.filter(field => !row?.includes(`\`${field}\``))).toEqual([])
  })
})
