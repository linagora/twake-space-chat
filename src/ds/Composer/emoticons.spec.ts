import { emoticonBefore, isEmoticon } from './emoticons'

describe('emoticonBefore', () => {
  it.each([
    [':)', '🙂'],
    [':-)', '🙂'],
    [':(', '🙁'],
    [':-(', '🙁'],
    [':D', '😄'],
    [':-D', '😄'],
    [';)', '😉'],
    [';-)', '😉'],
    [':P', '😛'],
    [':p', '😛'],
    [':-P', '😛'],
    [':-p', '😛'],
    [';P', '😜'],
    [';p', '😜'],
    [':O', '😮'],
    [':o', '😮'],
    [':-O', '😮'],
    [':-o', '😮'],
    [":'(", '😢'],
    [':|', '😐'],
    [':-|', '😐'],
    [':/', '😕'],
    [':-/', '😕'],
    ['XD', '😆'],
    ['xD', '😆'],
    ['B)', '😎'],
    ['B-)', '😎'],
    [':*', '😘'],
    [':-*', '😘'],
    ['<3', '❤️'],
    ['</3', '💔'],
    [':3', '😺'],
    ['^^', '😊']
  ])('turns « %s » into %s', (token, emoji) => {
    expect(emoticonBefore(token, token.length)).toEqual({ start: 0, emoji })
  })

  it('finds the emoticon after a space, with its start at the first character of the token', () => {
    expect(emoticonBefore('ok :-D', 6)).toEqual({ start: 3, emoji: '😄' })
  })

  it('finds the emoticon after a new line', () => {
    expect(emoticonBefore('ok\n:D', 5)).toEqual({ start: 3, emoji: '😄' })
  })

  it('reads the emoticon that ends at the given index, not the end of the text', () => {
    expect(emoticonBefore('ok :D more', 5)).toEqual({ start: 3, emoji: '😄' })
  })

  it('takes the longest token: « </3 » is a broken heart, not a heart', () => {
    expect(emoticonBefore('a </3', 5)).toEqual({ start: 2, emoji: '💔' })
  })

  it.each(['abc:D', 'http://x:D', '12:30', 'abc:)', '12:3', 'a^^', 'abc:v'])(
    'leaves « %s » alone: the emoticon is glued to a word',
    text => {
      expect(emoticonBefore(text, text.length)).toBeNull()
    }
  )

  it.each([':v', ':V', 'ok :v'])(
    '« %s » is no emoticon of the composer: it is sent as typed',
    text => {
      expect(emoticonBefore(text, text.length)).toBeNull()
    }
  )

  it('knows no lowercase « :d »', () => {
    expect(emoticonBefore(':d', 2)).toBeNull()
    expect(emoticonBefore('ok :d', 5)).toBeNull()
  })

  it('finds nothing in plain text or an empty one', () => {
    expect(emoticonBefore('', 0)).toBeNull()
    expect(emoticonBefore('hello', 5)).toBeNull()
  })
})

describe('isEmoticon', () => {
  it.each([':P', ':D', ':p', ':o', ':O', ':v', ':V', ':-)', '<3'])(
    '« %s » is an emoticon',
    token => {
      expect(isEmoticon(token)).toBe(true)
    }
  )

  it.each([':Pa', ':d', ':smile', '', 'ok'])('« %s » is not', token => {
    expect(isEmoticon(token)).toBe(false)
  })
})
