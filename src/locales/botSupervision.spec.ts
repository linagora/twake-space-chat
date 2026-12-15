import en from './en.json'
import fr from './fr.json'

// D937: the words of the supervision of a bot account. The key names are the
// implementer's: the spec finds each English sentence, then asks the French
// file for the same key, translated (not the English left in).
interface Tree {
  [key: string]: string | Tree
}

function paths(tree: Tree, prefix = ''): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string'
      ? [[`${prefix}${key}`, value] as [string, string]]
      : paths(value, `${prefix}${key}.`)
  )
}

function lookup(tree: Tree, path: string): string | undefined {
  let node: string | Tree | undefined = tree
  for (const part of path.split('.')) {
    if (typeof node !== 'object') return undefined
    node = node[part]
  }
  return typeof node === 'string' ? node : undefined
}

const SENTENCES = [
  'Its owner can read this conversation',
  'Reading as %{name} (read only)',
  'Take over',
  'Bot · supervised'
]

describe.each(SENTENCES)('the sentence « %s »', sentence => {
  const keys = paths(en as Tree)
    .filter(([, text]) => text === sentence)
    .map(([key]) => key)

  it('is in the English file', () => {
    expect(keys.length).toBeGreaterThan(0)
  })

  it('is translated in the French file, under the same key', () => {
    for (const key of keys) {
      const french = lookup(fr, key)
      expect(french).toBeTruthy()
      expect(french).not.toBe(sentence)
    }
    expect(keys.length).toBeGreaterThan(0)
  })
})

describe('the sentence with the name of the bot', () => {
  it('keeps its %{name} in French', () => {
    const [key] = paths(en as Tree)
      .filter(([, text]) => text === 'Reading as %{name} (read only)')
      .map(([path]) => path)
    expect(lookup(fr as Tree, key ?? '')).toContain('%{name}')
  })
})
