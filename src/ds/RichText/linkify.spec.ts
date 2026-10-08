import { splitLinks } from './linkify'

describe('splitLinks', () => {
  it('cuts a text at its web addresses, without the end of the sentence', () => {
    expect(
      splitLinks('See https://matrix.to/#/!room/%24event, then (http://a.b).')
    ).toEqual([
      'See ',
      {
        href: 'https://matrix.to/#/!room/%24event',
        text: 'https://matrix.to/#/!room/%24event'
      },
      ', then (',
      { href: 'http://a.b', text: 'http://a.b' },
      ').'
    ])
  })

  it('leaves a text without address, or with another scheme, as it is', () => {
    expect(splitLinks('javascript:alert(1) and ftp://a.b')).toEqual([
      'javascript:alert(1) and ftp://a.b'
    ])
  })
})

describe('splitLinks, more cases', () => {
  it('links an address starting with www., towards https', () => {
    expect(splitLinks('go to www.example.com/a, ok')).toEqual([
      'go to ',
      { href: 'https://www.example.com/a', text: 'www.example.com/a' },
      ', ok'
    ])
    expect(splitLinks('mail me@www.example.com')).toEqual([
      'mail me@www.example.com'
    ])
  })

  it('keeps the parenthesis that closes one of the address', () => {
    const wiki = 'https://en.wikipedia.org/wiki/Foo_(bar)'
    expect(splitLinks(`see (${wiki}).`)).toEqual([
      'see (',
      { href: wiki, text: wiki },
      ').'
    ])
  })
})

describe('splitLinks phone numbers', () => {
  it('finds international and French numbers', () => {
    expect(splitLinks('Call +33 1 23 45 67 89 or 06.12.34.56.78.')).toEqual([
      'Call ',
      { phone: '+33 1 23 45 67 89' },
      ' or ',
      { phone: '06.12.34.56.78' },
      '.'
    ])
    expect(splitLinks('+1 (415) 555-0100')).toEqual([
      { phone: '+1 (415) 555-0100' }
    ])
  })

  it('leaves dates, prices, ids and numbers inside an address alone', () => {
    for (const text of [
      'on 2026-10-08 it cost 1234567.89',
      'order 123456789012345678',
      'room 0612345',
      'version 1.2.3.4.5.6.7'
    ]) {
      expect(splitLinks(text)).toEqual([text])
    }
    expect(splitLinks('https://a.b/call/0612345678 ok')).toEqual([
      {
        href: 'https://a.b/call/0612345678',
        text: 'https://a.b/call/0612345678'
      },
      ' ok'
    ])
  })
})
