import { messageLabel, shortQuote } from './messageLabel'

describe('messageLabel', () => {
  it('reads author, text, time, read state and the quote, in that order', () => {
    expect(
      messageLabel({
        author: 'Alice',
        body: 'Hello **there**',
        time: '10:02',
        status: 'Read',
        quote: 'In reply to Bob: Hi'
      })
    ).toBe('Alice, Hello **there**, 10:02, Read, In reply to Bob: Hi')
  })

  it('leaves out what is absent', () => {
    expect(messageLabel({ author: 'Bob', body: '', time: '9:00' })).toBe(
      'Bob, 9:00'
    )
  })

  it('says a message is forwarded right after its author, before the text', () => {
    expect(
      messageLabel({
        author: 'Alice',
        forwarded: 'Forwarded message',
        body: 'the news',
        time: '10:02',
        status: 'Read',
        quote: 'In reply to Bob: Hi'
      })
    ).toBe(
      'Alice, Forwarded message, the news, 10:02, Read, In reply to Bob: Hi'
    )
  })

  it('says nothing of a forward for a message somebody wrote', () => {
    expect(
      messageLabel({
        author: 'Alice',
        forwarded: null,
        body: 'the news',
        time: '10:02'
      })
    ).toBe('Alice, the news, 10:02')
  })

  it('cuts a long quote', () => {
    expect(shortQuote('x'.repeat(200)).length).toBe(81)
  })
})
