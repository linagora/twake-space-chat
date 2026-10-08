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
