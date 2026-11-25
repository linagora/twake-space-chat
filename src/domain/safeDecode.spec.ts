import { safeDecode } from './safeDecode'

// Issue #1446: an address or a link is written by whoever sends it; a
// percent escape that does not decode names nothing, and never throws
describe('safeDecode', () => {
  it.each([
    ['!a%3Atwake.app', '!a:twake.app'],
    ['%40bob%3Ax', '@bob:x'],
    ['!a:t', '!a:t'],
    ['', '']
  ])('decodes %s', (text, decoded) => {
    expect(safeDecode(text)).toBe(decoded)
  })

  it.each(['%E0', '%E0%A4%A', '%', '!a%ZZ'])(
    'reads %s, a broken escape, as nothing',
    text => {
      expect(safeDecode(text)).toBeNull()
    }
  )
})
