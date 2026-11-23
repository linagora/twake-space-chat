import { EVERYONE_MENTION } from '@/domain/mention'

import {
  buildEditContent,
  buildTextContent,
  mentionsOfContent,
  mentionRepliedAuthor
} from './mentionContent'

describe('buildTextContent', () => {
  it('sends a plain text with empty m.mentions, so no server guesses any', () => {
    expect(buildTextContent('hello', [])).toEqual({
      msgtype: 'm.text',
      body: 'hello',
      'm.mentions': {}
    })
  })

  it('links each mentioned name and lists the people to notify', () => {
    const content = buildTextContent('Jean Lepierre and Jean <3\nok', [
      { userId: '@jean:t', name: 'Jean' },
      { userId: '@jl:t', name: 'Jean Lepierre' }
    ])

    expect(content['m.mentions']).toEqual({ user_ids: ['@jean:t', '@jl:t'] })
    expect(content.formatted_body).toBe(
      '<a href="https://matrix.to/#/%40jl%3At">Jean Lepierre</a> and ' +
        '<a href="https://matrix.to/#/%40jean%3At">Jean</a> &lt;3<br>ok'
    )
    expect(content.body).toBe('Jean Lepierre and Jean <3\nok')
  })

  it('formats Markdown and keeps the text as typed in the body', () => {
    const content = buildTextContent('**Jean** ok', [
      { userId: '@jean:t', name: 'Jean' }
    ])

    expect(content.formatted_body).toBe(
      '<strong><a href="https://matrix.to/#/%40jean%3At">Jean</a></strong> ok'
    )
    expect(content.body).toBe('**Jean** ok')
    expect(buildTextContent('*hi*', []).formatted_body).toBe('<em>hi</em>')
  })

  it('never links a name inside the markup it generated', () => {
    const pill = '<a href="https://matrix.to/#/%40a%3Ab">'
    const formatted = (text: string, name: string): unknown =>
      buildTextContent(text, [{ userId: '@a:b', name }]).formatted_body

    expect(formatted('*em*', 'em')).toBe(`<em>${pill}em</a></em>`)
    expect(formatted('- li', 'li')).toBe(`<ul><li>${pill}li</a></li></ul>`)
    expect(formatted('> quote t', 't')).toBe(
      `<blockquote>quote ${pill}t</a></blockquote>`
    )
    expect(formatted('Tom & m', 'm')).toBe(`Tom &amp; ${pill}m</a>`)
    expect(formatted('a > t', 't')).toBe(`a &gt; ${pill}t</a>`)
    expect(formatted('[doc](https://example.org/Marie) Marie', 'Marie')).toBe(
      `<a href="https://example.org/Marie">doc</a> ${pill}Marie</a>`
    )
  })

  it('links a name only as a whole word, outside code and typed links', () => {
    const pill = '<a href="https://matrix.to/#/%40a%3Ab">'
    const formatted = (text: string, name: string): unknown =>
      buildTextContent(text, [{ userId: '@a:b', name }]).formatted_body

    expect(formatted('Jeanne and Jean', 'Jean')).toBe(
      `Jeanne and ${pill}Jean</a>`
    )
    expect(formatted('Élodiee, Élodie!', 'Élodie')).toBe(
      `Élodiee, ${pill}Élodie</a>!`
    )
    expect(formatted('Jean P.Ok', 'Jean P.')).toBe(`${pill}Jean P.</a>Ok`)
    expect(formatted('`Marie` Marie', 'Marie')).toBe(
      `<code>Marie</code> ${pill}Marie</a>`
    )
    expect(formatted('[Marie](https://example.org) Marie', 'Marie')).toBe(
      `<a href="https://example.org">Marie</a> ${pill}Marie</a>`
    )
    expect(formatted('Tom & Jerry, hi', 'Tom & Jerry')).toBe(
      `${pill}Tom &amp; Jerry</a>, hi`
    )
    expect(formatted("O'Neil's mug", "O'Neil")).toBe(
      `${pill}O&#39;Neil</a>&#39;s mug`
    )
  })

  it('links a room by its alias or id without notifying anybody', () => {
    const content = buildTextContent('see #general:t and #Lobby', [
      { userId: '#general:t', name: '#general:t' },
      { userId: '!lobby:t', name: '#Lobby' }
    ])

    expect(content['m.mentions']).toEqual({})
    expect(content.formatted_body).toBe(
      'see <a href="https://matrix.to/#/%23general%3At">#general:t</a> and ' +
        '<a href="https://matrix.to/#/!lobby%3At">#Lobby</a>'
    )
  })

  it('notifies everyone for « @room », kept as text', () => {
    const content = buildTextContent('@room hi Jean', [
      { userId: '@room', name: '@room' },
      { userId: '@jean:t', name: 'Jean' }
    ])

    expect(content['m.mentions']).toEqual({
      user_ids: ['@jean:t'],
      room: true
    })
    expect(content.formatted_body).toBe(
      '@room hi <a href="https://matrix.to/#/%40jean%3At">Jean</a>'
    )
    expect(
      buildTextContent('@room hi', [{ userId: '@room', name: '@room' }])
    ).toEqual({
      msgtype: 'm.text',
      body: '@room hi',
      'm.mentions': { room: true }
    })
  })
})

describe('mentionRepliedAuthor', () => {
  it('mentions the author of the answered message, once', () => {
    const reply = buildTextContent('yes Jean', [
      { userId: '@jean:t', name: 'Jean' }
    ])

    expect(
      mentionRepliedAuthor(reply, '@alice:t', '@me:t')['m.mentions']
    ).toEqual({ user_ids: ['@jean:t', '@alice:t'] })
    expect(
      mentionRepliedAuthor(reply, '@jean:t', '@me:t')['m.mentions']
    ).toEqual({ user_ids: ['@jean:t'] })
  })

  it('never mentions the sender, nor an author not known', () => {
    const reply = buildTextContent('yes', [])

    expect(mentionRepliedAuthor(reply, '@me:t', '@me:t')).toBe(reply)
    expect(mentionRepliedAuthor(reply, undefined, '@me:t')).toBe(reply)
  })
})

describe('buildEditContent', () => {
  const jean = { userId: '@jean:t', name: 'Jean' }
  const original = buildTextContent('hi Jean & @room', [jean, EVERYONE_MENTION])

  it('keeps the mentions of the original that the text still holds', () => {
    const edit = buildEditContent('hello Jean & @room', original, [], false)

    expect(edit['m.new_content']).toMatchObject({
      'm.mentions': { user_ids: ['@jean:t'], room: true }
    })
    expect(
      (edit['m.new_content'] as { formatted_body: string }).formatted_body
    ).toContain('<a href="https://matrix.to/#/%40jean%3At">Jean</a> &amp;')
    // Nobody is newly named: nobody is told again
    expect(edit['m.mentions']).toEqual({})
  })

  it('drops a mention whose name was erased, and tells only a new person', () => {
    const lea = { userId: '@lea:t', name: 'Léa' }
    const edit = buildEditContent('hi Léa', original, [lea], false)

    expect(edit['m.new_content']).toMatchObject({
      'm.mentions': { user_ids: ['@lea:t'] }
    })
    expect(edit['m.mentions']).toEqual({ user_ids: ['@lea:t'] })
  })
})

describe('mentionsOfContent', () => {
  it('reads a person whose name starts with « http »', () => {
    const original = buildTextContent('Hi httpbin', [
      { userId: '@h:x', name: 'httpbin' }
    ])

    expect(mentionsOfContent(original)).toEqual([
      { userId: '@h:x', name: 'httpbin' }
    ])
  })

  it('reads a person named like an address, with another address', () => {
    const name = 'https://matrix.to/#/'
    const original = buildTextContent(`Hi ${name}`, [{ userId: '@h:x', name }])

    expect(mentionsOfContent(original)).toEqual([{ userId: '@h:x', name }])
  })

  it('ignores a pasted matrix.to address, encoded or not', () => {
    for (const address of [
      'https://matrix.to/#/@h:x',
      'https://matrix.to/#/%40h%3Ax',
      'https://matrix.to/#/@h:x?via=y'
    ]) {
      expect(
        mentionsOfContent({
          formatted_body: `<a href="${address}">${address}</a>`
        })
      ).toEqual([])
    }
  })

  it('ignores an address shown decoded under an encoded link', () => {
    expect(
      mentionsOfContent({
        formatted_body:
          '<a href="https://matrix.to/#/%40h%3Ax">https://matrix.to/#/@h:x</a>'
      })
    ).toEqual([])
  })

  it('reads an escaped name, and an escaped address as an address', () => {
    const address = 'https://matrix.to/#/@h:x?via=a&amp;via=b'
    expect(
      mentionsOfContent({
        formatted_body:
          '<a href="https://matrix.to/#/%40h%3Ax">A &amp; B</a> ' +
          `<a href="${address}">https://matrix.to/#/@h:x?via=a&via=b</a>`
      })
    ).toEqual([{ userId: '@h:x', name: 'A & B' }])
  })

  it('keeps a person whose name is not valid percent-encoding', () => {
    expect(
      mentionsOfContent({
        formatted_body: '<a href="https://matrix.to/#/%40h%3Ax">100% sure</a>'
      })
    ).toEqual([{ userId: '@h:x', name: '100% sure' }])
  })

  it('keeps such a person when the link has a bad encoding too', () => {
    expect(
      mentionsOfContent({
        formatted_body:
          '<a href="https://matrix.to/#/%40h%3Ax?via=a%">100% sure</a>'
      })
    ).toEqual([{ userId: '@h:x', name: '100% sure' }])
  })

  it('skips a link to anything but a person or a room', () => {
    expect(
      mentionsOfContent({
        formatted_body: '<a href="https://matrix.to/#/jean">Jean</a>'
      })
    ).toEqual([])
  })

  it('skips a link whose id is not valid percent-encoding', () => {
    expect(
      mentionsOfContent({
        formatted_body: '<a href="https://matrix.to/#/%40%zz">Jean</a>'
      })
    ).toEqual([])
  })
})

describe('buildEditContent, who is told', () => {
  it('tells nobody new for a message that was never one', () => {
    const edit = buildEditContent('plain', undefined, [], false)

    expect(edit['m.mentions']).toEqual({})
    expect(edit.body).toBe('* plain')
  })

  it('tells the room only the first time', () => {
    const everyone = { userId: '@room', name: '@room' }
    const quiet = buildTextContent('hi', [])

    expect(
      buildEditContent('hi @room', quiet, [everyone], false)['m.mentions']
    ).toEqual({ room: true })
    expect(
      buildEditContent(
        'hi @room',
        buildTextContent('@room', [everyone]),
        [everyone],
        false
      )['m.mentions']
    ).toEqual({})
  })

  it('tells a person added beside someone already named', () => {
    const jean = { userId: '@jean:t', name: 'Jean' }
    const lea = { userId: '@lea:t', name: 'Léa' }

    const edit = buildEditContent(
      'Jean Léa',
      buildTextContent('Jean', [jean]),
      [lea],
      false
    )

    expect(edit['m.mentions']).toEqual({ user_ids: ['@lea:t'] })
  })

  it('keeps the kind of message', () => {
    expect(buildEditContent('waves', undefined, [], true).msgtype).toBe(
      'm.emote'
    )
  })
})

describe('buildEditContent of a message with headings', () => {
  it('keeps the headings and the list of an edited release note', () => {
    const note = (fix: string): string =>
      "## Twake Chat 0.17.1: what's new on 21 November\n\n" +
      `### Fixed\n- ${fix}\n- Links open again\n\n— CoolClaude`
    const original = buildTextContent(note('Mentions list 25 people'), [])

    const edit = buildEditContent(
      note('The mention list offers 25 people'),
      original,
      [],
      false
    )

    const { formatted_body: formatted } = edit['m.new_content'] as {
      formatted_body: string
    }
    expect(formatted).toContain(
      '<h2>Twake Chat 0.17.1: what&#39;s new on 21 November</h2>'
    )
    expect(formatted).toContain('<h3>Fixed</h3>')
    expect(formatted).toContain(
      '<ul><li>The mention list offers 25 people</li><li>Links open again</li></ul>'
    )
    expect(formatted).not.toMatch(/#{1,6} /)
  })
})

describe('buildEditContent of a person named « httpbin »', () => {
  it('keeps the pill and the mention, and notifies nobody again', () => {
    const original = buildTextContent('Hi httpbin', [
      { userId: '@h:x', name: 'httpbin' }
    ])

    const edit = buildEditContent('Hi httpbin', original, [], false)

    expect(edit['m.new_content']).toEqual(original)
    expect(edit['m.mentions']).toEqual({})
  })
})
