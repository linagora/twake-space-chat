import {
  BOT_NAME_MAX,
  BOT_QUOTA,
  botSlugAttempt,
  botSlugFromName,
  botSlugOf,
  isBotSuspended,
  isValidBotName,
  isValidBotSlug
} from './botAccount'

// D946: the id of a bot account is `@bot.<owner localpart>.<slug>`, the slug
// `[a-z0-9-]{2,32}` (no dot, so that the id reads from the right); the name
// is chosen by the owner, 1 to 48 characters; 5 bots at most per owner.
describe('the slug a bot account takes from its name', () => {
  it.each([
    ['Hermes', 'hermes'],
    ['Hermes Agent', 'hermes-agent'],
    ['  Hermes   Agent  ', 'hermes-agent'],
    ['Éloïse du Sud', 'eloise-du-sud'],
    ['agent_v2.1 (test)', 'agent-v2-1-test'],
    ['--Hermes--', 'hermes'],
    ['A/B tests', 'a-b-tests']
  ])('turns « %s » into %s', (name, slug) => {
    expect(botSlugFromName(name)).toBe(slug)
  })

  it('keeps at most 32 characters, never ending on a dash', () => {
    const slug = botSlugFromName('a'.repeat(31) + ' bcdef')

    expect(slug.length).toBeLessThanOrEqual(32)
    expect(slug.endsWith('-')).toBe(false)
    expect(isValidBotSlug(slug)).toBe(true)
  })

  it('gives nothing when no letter or digit is left', () => {
    expect(botSlugFromName('日本語 !!!')).toBe('')
    expect(botSlugFromName('')).toBe('')
  })
})

describe('a valid slug, [a-z0-9-]{2,32}', () => {
  it.each(['ab', 'hermes', 'agent-1', 'a'.repeat(32), '-a'])(
    'accepts %s',
    slug => {
      expect(isValidBotSlug(slug)).toBe(true)
    }
  )

  it.each([
    '',
    'a',
    'a'.repeat(33),
    'Hermes',
    'my.agent',
    'my_agent',
    'my agent',
    'agént'
  ])('refuses « %s »', slug => {
    expect(isValidBotSlug(slug)).toBe(false)
  })
})

describe('a valid name, 1 to 48 characters', () => {
  it('accepts a name of 1 to 48 characters, spaces around ignored', () => {
    expect(isValidBotName('H')).toBe(true)
    expect(isValidBotName('  Hermes  ')).toBe(true)
    expect(isValidBotName('x'.repeat(BOT_NAME_MAX))).toBe(true)
  })

  it('refuses an empty name, blank, or longer than 48', () => {
    expect(BOT_NAME_MAX).toBe(48)
    expect(isValidBotName('')).toBe(false)
    expect(isValidBotName('   ')).toBe(false)
    expect(isValidBotName('x'.repeat(BOT_NAME_MAX + 1))).toBe(false)
  })
})

it('allows 5 bots to an owner', () => {
  expect(BOT_QUOTA).toBe(5)
})

describe('a bot suspended by the side service (D946)', () => {
  const ACTIVE = { userId: '@bot.alice.hermes:localhost', name: 'Hermes' }

  it('is suspended when its status says so, whatever the reason', () => {
    for (const suspendedReason of [
      'identity_changed',
      'backup_changed',
      'unknown_device'
    ] as const) {
      expect(
        isBotSuspended({ ...ACTIVE, status: 'suspended', suspendedReason })
      ).toBe(true)
    }
  })

  it('is active when it carries nothing but its id and its name', () => {
    expect(isBotSuspended(ACTIVE)).toBe(false)
  })
})

// 2026-12-17: the owner never types the identifier. It comes from the name; a
// name that leaves fewer than 2 characters gets « bot »; a slug taken takes
// -2, -3, … without ever passing 32 characters.
describe('the identifier given to a bot whatever its name', () => {
  it.each([
    ['Hermes Agent', 'hermes-agent'],
    ['Éloïse du Sud', 'eloise-du-sud'],
    ['agent_v2.1 (test)', 'agent-v2-1-test'],
    ['日本語 !!!', 'bot'],
    ['', 'bot'],
    ['a', 'bot'],
    ['!a!', 'bot'],
    ['a1', 'a1']
  ])('turns « %s » into %s', (name, slug) => {
    expect(botSlugOf(name)).toBe(slug)
  })

  it('is always a valid slug', () => {
    for (const name of [
      '',
      'x',
      'a'.repeat(80),
      'a'.repeat(31) + ' bcdef',
      '--'
    ]) {
      expect(isValidBotSlug(botSlugOf(name))).toBe(true)
    }
  })
})

describe('the identifier of the next try when one is taken', () => {
  it('is the slug itself on the first try, then -2, -3', () => {
    expect(botSlugAttempt('hermes', 1)).toBe('hermes')
    expect(botSlugAttempt('hermes', 2)).toBe('hermes-2')
    expect(botSlugAttempt('hermes', 3)).toBe('hermes-3')
  })

  it.each([2, 3, 10])(
    'stays a valid slug of 32 characters at most on try %i',
    attempt => {
      const slug = botSlugAttempt('a'.repeat(32), attempt)

      expect(slug.length).toBeLessThanOrEqual(32)
      expect(slug.endsWith(`-${String(attempt)}`)).toBe(true)
      expect(isValidBotSlug(slug)).toBe(true)
    }
  )
})
