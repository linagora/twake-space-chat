import {
  applyFormat,
  formatOfKey,
  linkChange,
  linkTarget,
  normalizeUrl,
  pasteLink,
  type TextFormat
} from './applyFormat'

/** The text after the change, with « [ » and « ] » around the selection. */
const run = (marked: string, format: Exclude<TextFormat, 'link'>): string => {
  const start = marked.indexOf('[')
  const end = marked.indexOf(']') - 1
  const text = marked.replace('[', '').replace(']', '')
  const change = applyFormat(text, start, end, format)
  const next =
    text.slice(0, change.from) + change.insert + text.slice(change.to)
  const [from, to] = change.selection
  return `${next.slice(0, from)}[${next.slice(from, to)}]${next.slice(to)}`
}

describe('applyFormat', () => {
  it('wraps the selection, spaces left outside', () => {
    expect(run('say [hello ]now', 'bold')).toBe('say **[hello]** now')
    expect(run('[it]', 'italic')).toBe('_[it]_')
    expect(run('[old]', 'strike')).toBe('~~[old]~~')
    expect(run('[x]', 'underline')).toBe('<u>[x]</u>')
    expect(run('[a < b]', 'code')).toBe('`[a < b]`')
  })

  it('puts the caret between the marks when nothing is selected', () => {
    expect(run('a []b', 'bold')).toBe('a **[]**b')
  })

  it('takes the marks off on a second press, inside or around', () => {
    expect(run('**[bold]**', 'bold')).toBe('[bold]')
    expect(run('[**bold**]', 'bold')).toBe('[bold]')
  })

  it('prefixes every selected line, numbers counted', () => {
    expect(run('[one\ntwo]', 'bullet_list')).toBe('[- one\n- two]')
    expect(run('[one\n\ntwo]', 'ordered_list')).toBe('[1. one\n\n2. two]')
    expect(run('a\nqu[]ote', 'quote')).toBe('a\n> quote[]')
  })

  it('takes the prefix off when every line has it', () => {
    expect(run('[> one\n> two]', 'quote')).toBe('[one\ntwo]')
    expect(run('[1. one\n2. two]', 'ordered_list')).toBe('[one\ntwo]')
  })

  it('puts a code block on lines of its own, indentation kept', () => {
    expect(run('see [if (a) {\n  b()\n}] now', 'code_block')).toBe(
      'see \n```\n[if (a) {\n  b()\n}]\n```\n now'
    )
    expect(run('[]', 'code_block')).toBe('```\n[]\n```')
  })

  it('takes a code block off on a second press', () => {
    expect(run('```\n[x = 1]\n```', 'code_block')).toBe('[x = 1]')
  })
})

describe('formatOfKey', () => {
  type Press = Parameters<typeof formatOfKey>[0]
  const press = (code: string, keys: Partial<Press> = {}): Press => ({
    code,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    ...keys
  })

  it('reads the shortcuts of Slack with ⌘ on a Mac, Ctrl elsewhere', () => {
    expect(formatOfKey(press('KeyB', { metaKey: true }), true)).toBe('bold')
    expect(formatOfKey(press('KeyB', { ctrlKey: true }), false)).toBe('bold')
    expect(
      formatOfKey(press('KeyC', { metaKey: true, shiftKey: true }), true)
    ).toBe('code')
    expect(
      formatOfKey(
        press('KeyC', { metaKey: true, shiftKey: true, altKey: true }),
        true
      )
    ).toBe('code_block')
  })

  // On a Mac, Ctrl works for the formats as ⌘ does, like the keys of
  // Settings › Shortcuts (Clément, 2026-11-20)
  it.each<[string, Partial<Press>]>([
    ['⌘B', { metaKey: true }],
    ['Ctrl+B', { ctrlKey: true }],
    ['Ctrl+⌘+B', { ctrlKey: true, metaKey: true }]
  ])('reads %s on a Mac as bold', (_name, keys) => {
    expect(formatOfKey(press('KeyB', keys), true)).toBe('bold')
  })

  it('reads Ctrl+Shift+C on a Mac as code, as ⌘⇧C', () => {
    expect(
      formatOfKey(press('KeyC', { ctrlKey: true, shiftKey: true }), true)
    ).toBe('code')
  })

  it('never reads Alt+B as bold, on a Mac or elsewhere', () => {
    expect(formatOfKey(press('KeyB', { altKey: true }), true)).toBeNull()
    expect(formatOfKey(press('KeyB', { altKey: true }), false)).toBeNull()
  })

  it('never takes ⊞ (Meta) for Ctrl off a Mac', () => {
    expect(formatOfKey(press('KeyB', { metaKey: true }), false)).toBeNull()
  })

  it('leaves other keys alone', () => {
    expect(formatOfKey(press('KeyB'), true)).toBeNull()
    expect(formatOfKey(press('KeyZ', { metaKey: true }), true)).toBeNull()
  })
})

describe('pasteLink', () => {
  it('turns the selection into a link to the pasted address', () => {
    expect(pasteLink('see docs now', 4, 8, ' https://a.b/c\n')).toEqual({
      from: 4,
      to: 8,
      insert: '[docs](https://a.b/c)',
      selection: [25, 25]
    })
  })

  it('leaves any other paste alone', () => {
    expect(pasteLink('see docs', 4, 4, 'https://a.b')).toBeNull()
    expect(pasteLink('see docs', 4, 8, 'read https://a.b')).toBeNull()
    expect(pasteLink('see docs', 4, 8, 'https://a.b https://c.d')).toBeNull()
    expect(pasteLink('see docs', 4, 8, 'javascript:alert(1)')).toBeNull()
  })
})

describe('linkTarget', () => {
  it('starts from the selection as text', () => {
    expect(linkTarget('see docs now', 4, 8)).toEqual({
      from: 4,
      to: 8,
      text: 'docs',
      url: ''
    })
  })

  it('finds the link the caret or the selection is in', () => {
    const text = 'a [docs](https://a.b) z'
    const found = { from: 2, to: 21, text: 'docs', url: 'https://a.b' }
    expect(linkTarget(text, 5, 5)).toEqual(found)
    expect(linkTarget(text, 3, 7)).toEqual(found)
    expect(linkTarget(text, 0, 0).url).toBe('')
    expect(linkTarget(text, 1, 5).url).toBe('')
  })
})

describe('normalizeUrl', () => {
  it('accepts web addresses, www. getting https://', () => {
    expect(normalizeUrl(' https://a.b/c ')).toBe('https://a.b/c')
    expect(normalizeUrl('http://a.b')).toBe('http://a.b')
    expect(normalizeUrl('www.a.b')).toBe('https://www.a.b')
  })

  it('refuses the rest', () => {
    for (const bad of [
      '',
      'a.b',
      'javascript:alert(1)',
      'https://',
      'https://a b',
      'https://a.b/)'
    ])
      expect(normalizeUrl(bad)).toBeNull()
  })
})

describe('linkChange', () => {
  it('writes the link over the target, the caret after it', () => {
    expect(linkChange({ from: 4, to: 8 }, 'docs', 'https://a.b')).toEqual({
      from: 4,
      to: 8,
      insert: '[docs](https://a.b)',
      selection: [23, 23]
    })
  })

  it('uses the address as text when there is none', () => {
    expect(linkChange({ from: 0, to: 0 }, ' ', 'https://a.b').insert).toBe(
      '[https://a.b](https://a.b)'
    )
  })
})

describe('applyFormat on an indented list', () => {
  it('takes the marker off an indented line and keeps its indentation', () => {
    expect(run('[  - one\n  - two]', 'bullet_list')).toBe('[  one\n  two]')
    expect(run('[\t1. one\n\t2. two]', 'ordered_list')).toBe('[\tone\n\ttwo]')
    expect(run('[    * one]', 'bullet_list')).toBe('[    one]')
  })

  it('takes the markers off lines of several levels, each keeps its indentation', () => {
    expect(run('[- one\n  - two\n    - three]', 'bullet_list')).toBe(
      '[one\n  two\n    three]'
    )
  })

  it('takes the marker off when the caret alone is on an indented line', () => {
    expect(run('- a\n  - b[]', 'bullet_list')).toBe('- a\n  b[]')
  })
})

describe('applyFormat, the other list button on an item', () => {
  it('swaps the marker and keeps the indentation, indented or not', () => {
    expect(run('[  - a]', 'ordered_list')).toBe('[  1. a]')
    expect(run('[- a]', 'ordered_list')).toBe('[1. a]')
    expect(run('[  1. a]', 'bullet_list')).toBe('[  - a]')
    expect(run('[1. a]', 'bullet_list')).toBe('[- a]')
  })

  it('numbers several swapped items in order, each keeps its indentation', () => {
    expect(run('[- a\n  - b\n- c]', 'ordered_list')).toBe(
      '[1. a\n  2. b\n3. c]'
    )
  })

  it('puts the marker before an indented line that has none, as today', () => {
    expect(run('[  text]', 'bullet_list')).toBe('[-   text]')
  })
})
