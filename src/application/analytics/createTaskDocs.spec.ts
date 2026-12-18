import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const read = (path: string): string =>
  readFileSync(join(__dirname, path), 'utf8')

describe('the events of the form of Twake Tasks', () => {
  const catalogue = read('events.ts')
  const docs = read('../../../docs/analytics.md')
  const rowOf = (name: string): string =>
    docs.split('\n').find(line => line.startsWith(`| \`${name}\``)) ?? ''

  it.each([
    ['task_form_opened', '`input`'],
    ['task_form_closed', '`outcome`']
  ])('%s is in the catalogue and documented', (name, property) => {
    expect(catalogue).toContain(`name: '${name}'`)
    expect(rowOf(name)).toContain(property)
  })
})
