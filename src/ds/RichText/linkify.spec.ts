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

describe('splitLinks, bare domains', () => {
  // A bare domain with a known ending is a link towards https (Bob, 2026-10-23)
  it.each([
    ['facebook.com', 'facebook.com'],
    ['Facebook.COM', 'Facebook.COM'],
    ['see linagora.com/path?a=1.', 'linagora.com/path?a=1'],
    ['(facebook.com)', 'facebook.com'],
    ['it is on facebook.com.', 'facebook.com'],
    ['bbc.co.uk/news, then', 'bbc.co.uk/news'],
    ['twake-chat.linagora.fr/', 'twake-chat.linagora.fr/'],
    ['www.example.org', 'www.example.org']
  ])('links %s', (text, url) => {
    expect(splitLinks(text)).toContainEqual({
      href: `https://${url}`,
      text: url
    })
  })

  it.each([
    'me@facebook.com',
    'jean.it@linagora.com',
    'report.pdf',
    'README.md and run.sh',
    'archive.zip',
    'version 1.2.3, v2.0 or 12.5',
    'e.g. etc.',
    'node.js',
    'example.comment',
    'path/to/example.com',
    'facebook.com.evil'
  ])('leaves %s alone', text => {
    expect(splitLinks(text)).toEqual([text])
  })

  it('keeps the scheme an address was written with', () => {
    expect(splitLinks('http://facebook.com')).toEqual([
      { href: 'http://facebook.com', text: 'http://facebook.com' }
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

describe('splitLinks, room addresses', () => {
  it('links the address of a Matrix room, without the end of the sentence', () => {
    expect(splitLinks('Join #general:linagora.com.')).toEqual([
      'Join ',
      {
        href: 'https://matrix.to/#/#general:linagora.com',
        text: '#general:linagora.com'
      },
      '.'
    ])
    expect(splitLinks('#dev:localhost:8008')).toEqual([
      {
        href: 'https://matrix.to/#/#dev:localhost:8008',
        text: '#dev:localhost:8008'
      }
    ])
  })

  it('leaves a hashtag, or a # inside a word, as it is', () => {
    expect(splitLinks('#1: done, #tag and a#b:c.d')).toEqual([
      '#1: done, #tag and a#b:c.d'
    ])
  })
})

describe('splitLinks, user ids', () => {
  it.each([
    ['@work:twake.app'],
    ['@bob:linagora.com'],
    ['@bob:localhost:8008']
  ])('links the Matrix user id %s', id => {
    expect(splitLinks(`ping ${id}`)).toEqual([
      'ping ',
      { href: `https://matrix.to/#/${id}`, text: id }
    ])
  })

  it('keeps the end of the sentence out of the link', () => {
    expect(splitLinks('see @work:twake.app. ok')).toEqual([
      'see ',
      { href: 'https://matrix.to/#/@work:twake.app', text: '@work:twake.app' },
      '. ok'
    ])
  })

  it('leaves an e-mail, or a word glued before the @, as it is', () => {
    for (const text of ['bob@linagora.com', 'foo@bar:baz.com']) {
      expect(splitLinks(text)).toEqual([text])
    }
  })
})
