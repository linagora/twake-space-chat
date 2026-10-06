import { splitLinks } from './linkify'

describe('splitLinks', () => {
  it('cuts a text at its web addresses, without the end of the sentence', () => {
    expect(
      splitLinks('See https://matrix.to/#/!room/%24event, then (http://a.b).')
    ).toEqual([
      'See ',
      { href: 'https://matrix.to/#/!room/%24event' },
      ', then (',
      { href: 'http://a.b' },
      ').'
    ])
  })

  it('leaves a text without address, or with another scheme, as it is', () => {
    expect(splitLinks('javascript:alert(1) and www.a.b')).toEqual([
      'javascript:alert(1) and www.a.b'
    ])
  })
})
