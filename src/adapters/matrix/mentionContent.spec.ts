import { buildTextContent, mentionRepliedAuthor } from './mentionContent'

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
