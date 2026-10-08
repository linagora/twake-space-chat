import {
  applyFormat,
  formatOfKey,
  pasteLink,
  type TextFormat
} from './applyFormat'

/** The text after the change, with « [ » and « ] » around the selection. */
const run = (marked: string, format: TextFormat): string => {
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

  it('writes a link with the address to type selected', () => {
    expect(run('see [doc]', 'link')).toBe('see [doc]([url])')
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
    expect(formatOfKey(press('KeyB', { ctrlKey: true }), true)).toBeNull()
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
