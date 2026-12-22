import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const read = (path: string): string =>
  readFileSync(join(__dirname, path), 'utf8')

describe('the analytics catalogue', () => {
  const catalogue = read('events.ts')
  const docs = read('../../../docs/analytics.md')
  const names = [...catalogue.matchAll(/name: '([a-z_]+)'/g)].map(
    match => match[1] ?? ''
  )

  it('is documented event by event in docs/analytics.md', () => {
    const missing = names.filter(name => !docs.includes(`\`${name}\``))

    expect(names.length).toBeGreaterThan(50)
    expect(missing).toEqual([])
  })

  it.each([
    ['mention_jumped', ['roomId', 'isThread', 'count', 'input']],
    ['message_moved_to_thread', ['roomId', 'input']],
    ['attachment_opened_in_drive', ['roomId', 'input']],
    ['message_move_to_thread_failed', ['roomId', 'errorCode']]
  ])('names %s in the catalogue and documents its fields', (name, fields) => {
    const row = docs.split('\n').find(line => line.includes(`\`${name}\``))

    expect(names).toContain(name)
    expect(row).toBeDefined()
    expect(fields.filter(field => !row?.includes(`\`${field}\``))).toEqual([])
  })

  it('documents every change of the call window, the pop out of the tab too', () => {
    const changes =
      /name: 'call_window_changed'[\s\S]*?change:([\s\S]*?)\n\s*input:/.exec(
        catalogue
      )?.[1]
    const values = [...(changes ?? '').matchAll(/'([a-z_]+)'/g)].map(
      match => match[1] ?? ''
    )
    const row =
      docs.split('\n').find(line => line.includes('`call_window_changed`')) ??
      ''

    expect(values).toEqual(expect.arrayContaining(['popped_out', 'popped_in']))
    expect(values.filter(value => !row.includes(`\`${value}\``))).toEqual([])
  })
})
