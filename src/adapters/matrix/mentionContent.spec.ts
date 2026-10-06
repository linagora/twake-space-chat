import { buildTextContent } from './mentionContent'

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
})
