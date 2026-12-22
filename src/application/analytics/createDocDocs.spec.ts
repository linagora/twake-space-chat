import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const read = (path: string): string =>
  readFileSync(join(__dirname, path), 'utf8')

describe('the events of Twake Docs', () => {
  const catalogue = read('events.ts')
  const docs = read('../../../docs/analytics.md')
  const rowOf = (name: string): string =>
    docs.split('\n').find(line => line.startsWith(`| \`${name}\``)) ?? ''

  it.each([
    ['doc_form_opened', '`input`'],
    ['doc_form_closed', '`outcome`'],
    ['doc_link_opened', '|']
  ])('%s is in the catalogue and documented', (name, property) => {
    expect(catalogue).toContain(`name: '${name}'`)
    expect(rowOf(name)).toContain(property)
  })
})
