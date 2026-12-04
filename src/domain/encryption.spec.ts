import {
  isNotificationService,
  normalizeKeyOrPhrase,
  undecryptableHelpKey
} from './encryption'

describe('normalizeKeyOrPhrase', () => {
  const key = 'EsTc3jGqbn9aEsTc3jGqbn9aEsTc3jGqbn9aEsTc3jGqbn9a'

  it('strips the spaces and line breaks of a recovery key pasted in groups', () => {
    const groups = key.replace(/(.{4})(?=.)/g, '$1 ')
    expect(
      normalizeKeyOrPhrase(` ${groups.slice(0, 20)}\n${groups.slice(20)} `)
    ).toBe(key)
  })

  it('keeps the inner spaces of a security phrase and trims its ends', () => {
    expect(normalizeKeyOrPhrase('  correct horse battery staple \n')).toBe(
      'correct horse battery staple'
    )
  })

  it('treats a base58 string of 47 or 49 characters as a phrase', () => {
    expect(normalizeKeyOrPhrase(key.slice(1))).toBe(key.slice(1))
    expect(normalizeKeyOrPhrase(`${key}E`)).toBe(`${key}E`)
  })

  it('is null when the field is blank', () => {
    expect(normalizeKeyOrPhrase('  \n ')).toBe(null)
    expect(normalizeKeyOrPhrase('')).toBe(null)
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

// Need of 2026-11-14 (Clément): the session « NSE » of the iOS notification
// service extension of the Twake mobile app can neither show nor answer a
// verification; it is told by the name the device gave itself
describe('isNotificationService', () => {
  it.each(['NSE', 'nse', 'Twake NSE', 'twake nse', 'Twake Chat NSE (iOS)'])(
    'tells « %s » is a notification service',
    name => {
      expect(isNotificationService({ name })).toBe(true)
    }
  )

  it('tells the spelled-out name is a notification service', () => {
    expect(
      isNotificationService({ name: 'Notification Service Extension' })
    ).toBe(true)
  })

  // Need of 2026-11-15 (Clément): the phone's service names itself
  // « Twake Chat notifications »
  it.each([
    'Twake Chat notifications',
    'twake chat NOTIFICATIONS',
    'Twake Chat Notifications (iPhone)'
  ])('tells « %s » is a notification service', name => {
    expect(isNotificationService({ name })).toBe(true)
  })

  it.each([
    'Twake Chat',
    'Chat notifications settings on Safari',
    'Chrome on Mac',
    'Twake Chat (Chrome on macOS)',
    'E2E phone'
  ])('tells « %s » is a device of the person', name => {
    expect(isNotificationService({ name })).toBe(false)
  })

  it.each(['Defense', 'Dense laptop', 'Licensed', 'Ansel', 'Monsenor'])(
    'does not take the letters « nse » inside the word « %s » for the extension',
    name => {
      expect(isNotificationService({ name })).toBe(false)
    }
  )

  it('is false for a device that gave itself no name', () => {
    expect(isNotificationService({ name: null })).toBe(false)
    expect(isNotificationService({ name: '' })).toBe(false)
  })
})
