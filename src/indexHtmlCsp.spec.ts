import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('public/index.html under a script-src self policy', () => {
  it('carries no inline event handler attribute', () => {
    const html = readFileSync(join(__dirname, '../public/index.html'), 'utf8')
    const tags = html.match(/<[a-z][^>]*>/gi) ?? []

    const handlers = tags.filter(tag => /\son[a-z]+\s*=/i.test(tag))

    expect(handlers).toEqual([])
  })
})
