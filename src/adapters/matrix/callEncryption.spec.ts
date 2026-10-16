import { chooseCallEncryption, ENCRYPTED_KEY } from './callEncryption'

const member = (
  createdAt: number,
  flag?: boolean
): { createdAt: number; content: Record<string, unknown> } => ({
  createdAt,
  content: flag === undefined ? {} : { [ENCRYPTED_KEY]: flag }
})

describe('chooseCallEncryption', () => {
  it('follows the oldest membership, whatever the order of the state', () => {
    expect(
      chooseCallEncryption([member(30, false), member(10, true), member(20)])
    ).toBe(true)
    expect(chooseCallEncryption([member(5, false), member(10, true)])).toBe(
      false
    )
  })

  it('skips a membership with no flag, and is null without any', () => {
    expect(chooseCallEncryption([member(1), member(2, true)])).toBe(true)
    expect(chooseCallEncryption([member(1)])).toBeNull()
  })
})
