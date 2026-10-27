import { normalizeRecoveryKey, undecryptableHelpKey } from './encryption'

describe('normalizeRecoveryKey', () => {
  it('removes the spaces and line breaks of a pasted key', () => {
    expect(normalizeRecoveryKey(' EsTc  3jGq\nbn9a ')).toBe('EsTc3jGqbn9a')
  })

  it('is null when the field is empty', () => {
    expect(normalizeRecoveryKey('  \n ')).toBe(null)
  })
})

describe('undecryptableHelpKey', () => {
  it('advises to verify only an unverified device that a key may still reach', () => {
    expect(undecryptableHelpKey('missing_keys', false)).toBe(
      'chat.undecryptableHelp'
    )
    expect(undecryptableHelpKey('unknown', true)).toBe(
      'chat.undecryptableHelpNoKey'
    )
    expect(undecryptableHelpKey('historical', true)).toBe(
      'chat.undecryptableHelpHistorical'
    )
  })

  it('says why no key will come, whatever the device', () => {
    for (const verified of [true, false]) {
      expect(undecryptableHelpKey('before_joined', verified)).toBe(
        'chat.undecryptableHelpBeforeJoined'
      )
      expect(undecryptableHelpKey('withheld', verified)).toBe(
        'chat.undecryptableHelpWithheld'
      )
      expect(undecryptableHelpKey('untrusted_sender', verified)).toBe(
        'chat.undecryptableHelpUntrusted'
      )
    }
  })
})
