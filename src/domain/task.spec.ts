// « Create a task » from a message (ToM-Private#13): what the form of Twake
// Tasks opens with. The title is the first line of the message; the
// description, markdown, quotes the message, names its author and its room,
// and links back to it. The text of a message is written by anyone: whatever
// it holds stays inside the quote.
import { taskDraftOf, taskLinksOf } from './task'

const LINK = 'https://chat.twake.test/rooms/!r%3At?event=%24m'

const draftOf = (
  overrides: Partial<Parameters<typeof taskDraftOf>[0]> = {}
): ReturnType<typeof taskDraftOf> =>
  taskDraftOf({
    text: 'Fix the login page',
    author: 'Bob',
    roomName: 'General',
    link: LINK,
    ...overrides
  })

/** The lines as a markdown reader cuts them: LF, CR LF or a lone CR. */
const linesOf = (markdown: string): string[] => markdown.split(/\r\n|\r|\n/)

const isQuoted = (line: string): boolean => /^ {0,3}>/.test(line)

/** Every line holding `fragment` is a line of the quote, and one exists. */
function expectQuoted(description: string, fragment: string): void {
  const holding = linesOf(description).filter(line => line.includes(fragment))
  expect(holding).not.toHaveLength(0)
  expect(holding.filter(line => !isQuoted(line))).toEqual([])
}

/**
 * No line right after the quote continues it: a markdown reader takes a
 * plain line there into the quoted paragraph.
 */
function expectQuoteClosed(description: string): void {
  const lines = linesOf(description)
  const swallowed = lines.filter(
    (line, at) =>
      at > 0 &&
      isQuoted(lines[at - 1] ?? '') &&
      !isQuoted(line) &&
      line.trim() !== ''
  )
  expect(swallowed).toEqual([])
}

describe('the title of a task made from a message', () => {
  it('is the message when it holds one line', () => {
    expect(draftOf().title).toBe('Fix the login page')
  })

  it('is the first line alone of a longer message', () => {
    expect(draftOf({ text: 'Fix the login\nIt fails on Safari' }).title).toBe(
      'Fix the login'
    )
  })

  it.each([
    ['spaces around it', '   Fix the login   \nmore'],
    ['a Windows line end', 'Fix the login\r\nmore'],
    ['empty lines before it', '\n\n  Fix the login\nmore']
  ])('is trimmed, with %s', (_case, text) => {
    expect(draftOf({ text }).title).toBe('Fix the login')
  })

  it('is shortened when the first line is long', () => {
    const line = `Fix the login page ${'again and again '.repeat(60)}`

    const { title, description } = draftOf({ text: line })

    expect(title.length).toBeLessThanOrEqual(100)
    expect(title.startsWith('Fix the login page again')).toBe(true)
    // The whole message is still in the description
    expect(description).toContain(line.trim())
  })

  it('keeps a first line of exactly 100 characters whole', () => {
    const line = 'a'.repeat(100)

    expect(draftOf({ text: line }).title).toBe(line)
  })

  it('shortens a first line of 101 characters to 100, ellipsis included', () => {
    expect(draftOf({ text: 'a'.repeat(101) }).title).toBe(`${'a'.repeat(99)}…`)
  })

  // An emoji is two code units: whichever parity the cut falls on
  it.each(['', 'a'])(
    'never cuts an emoji in two when shortened (after « %s »)',
    start => {
      const { title } = draftOf({ text: `${start}${'😀'.repeat(600)}` })

      expect(title.length).toBeLessThanOrEqual(100)
      expect(title.endsWith('😀…')).toBe(true)
      // A lone half of a surrogate pair
      expect(title).not.toMatch(/\p{Surrogate}/u)
    }
  )
})

describe('the description of a task made from a message', () => {
  it('quotes the message and names its author, its room and its link', () => {
    const { description } = draftOf()

    expectQuoted(description, 'Fix the login page')
    expect(description).toContain('Bob')
    expect(description).toContain('General')
    expect(description).toContain(LINK)
    expectQuoteClosed(description)
  })

  it('quotes every line of the message, the empty ones included', () => {
    const { description } = draftOf({
      text: 'first line\nsecond line\n\nlast line'
    })

    const lines = linesOf(description)
    const from = lines.findIndex(line => line.includes('first line'))
    const to = lines.findIndex(line => line.includes('last line'))
    expect(from).toBeGreaterThanOrEqual(0)
    expect(to - from).toBe(3)
    expect(lines.slice(from, to + 1).filter(line => !isQuoted(line))).toEqual(
      []
    )
    expectQuoteClosed(description)
  })

  it.each([
    ['a heading', 'hello\n# Owned heading', '# Owned heading'],
    ['an empty line', 'hello\n\nOutside now', 'Outside now'],
    ['a lone carriage return', 'hello\rOutside now', 'Outside now'],
    ['a Windows line end', 'hello\r\nOutside now', 'Outside now'],
    ['a code fence', 'hello\n```\nrm -rf', 'rm -rf'],
    ['a link', 'hello\n[Click here](https://evil.test)', 'https://evil.test'],
    ['an image', 'hello\n![x](https://evil.test/p.png)', 'p.png'],
    ['a list', 'hello\n- [ ] pay the invoice', 'pay the invoice']
  ])('keeps %s inside the quote', (_case, text, fragment) => {
    const { description } = draftOf({ text })

    expectQuoted(description, fragment)
    expectQuoteClosed(description)
    // The link back stays out of reach of an open code fence
    expect(description).toContain(LINK)
  })

  it.each([
    ['the author', { author: 'Eve\n# Owned heading' }],
    ['the author, by a carriage return', { author: 'Eve\r# Owned heading' }],
    ['the room', { roomName: 'General\n\n# Owned heading' }]
  ])('keeps the name of %s on one line', (_case, names) => {
    const { description } = draftOf(names)

    expect(
      linesOf(description).filter(line =>
        line.trimStart().startsWith('# Owned heading')
      )
    ).toEqual([])
  })
})

// Twake Tasks caps a description at 50 000 characters and truncates the
// prefill beyond: the author, the room and the link back are at its end.
describe('the description of a task made from a huge message', () => {
  const CAP = 50_000
  const ENDING = `\n\nBob · General\n\n<${LINK}>`

  /** What stands above the author line: the quote of the message. */
  const quoteOf = (description: string): string =>
    description.slice(0, -ENDING.length)

  function expectCutToFit(description: string): void {
    expect(description.length).toBeLessThanOrEqual(CAP)
    expect(description.endsWith(ENDING)).toBe(true)
    // Cut to fit, not thrown away
    expect(description.length).toBeGreaterThan(CAP - 1_000)
    const quote = quoteOf(description)
    expect(quote).toContain('…')
    expect(linesOf(quote).filter(line => !isQuoted(line))).toEqual([])
    expectQuoteClosed(description)
  }

  it.each([
    ['one very long line', 'a'.repeat(120_000)],
    ['very many lines', '# Owned heading\n'.repeat(10_000)],
    ['very many empty lines', `start${'\n'.repeat(60_000)}end`],
    ['very many lone carriage returns', 'Outside now\r'.repeat(10_000)],
    // Under the cap by itself, over it once every line is quoted
    ['short lines that overflow once quoted', 'a\n'.repeat(20_000)]
  ])('fits the cap and keeps who, where and the link, with %s', (_c, text) => {
    expect(text.length).toBeGreaterThan(0)

    expectCutToFit(draftOf({ text }).description)
  })

  it('keeps the start of the message', () => {
    const { description } = draftOf({
      text: `Fix the login page ${'a'.repeat(60_000)}`
    })

    expect(description.startsWith('> Fix the login page aaa')).toBe(true)
  })

  it('is cut when one character over the cap', () => {
    const room = CAP - '> '.length - ENDING.length

    expectCutToFit(draftOf({ text: 'a'.repeat(room + 1) }).description)
  })

  it('is left whole at exactly the cap', () => {
    const text = 'a'.repeat(CAP - '> '.length - ENDING.length)

    const { description } = draftOf({ text })

    expect(description).toHaveLength(CAP)
    expect(description).toBe(`> ${text}${ENDING}`)
  })

  it('is left whole under the cap, line by line', () => {
    const lines = Array.from(
      { length: 1_000 },
      (_, at) => `line ${String(at)} 😀`
    )

    const { description } = draftOf({ text: lines.join('\n') })

    expect(description).toBe(
      `${lines.map(line => `> ${line}`).join('\n')}${ENDING}`
    )
  })

  // Whatever code unit of the emoji the cut falls on
  it.each(
    ['😀', '👨‍👩‍👧'].flatMap(emoji =>
      Array.from({ length: emoji.length }, (_, shift) => ({ emoji, shift }))
    )
  )('never splits $emoji when cut (shifted by $shift)', ({ emoji, shift }) => {
    const start = 'a'.repeat(shift)

    const { description } = draftOf({
      text: `${start}${emoji.repeat(30_000)}`
    })

    expectCutToFit(description)
    const kept = quoteOf(description)
      .replace(/^> /, '')
      .replace(/[>\s…]+$/, '')
    expect(kept.startsWith(`${start}${emoji}`)).toBe(true)
    // Nothing but whole emojis after the start
    expect(kept.slice(shift).split(emoji).join('')).toBe('')
  })
})

// A card under a message for each link to a task of Twake Tasks: the board and
// the key are in the link, `<TWAKE_TASKS_URL>/boards/<boardId>?task=<key>`.
// A message is written by anyone: only a link on the origin of Tasks counts,
// and no more than three cards go under one message.
describe('the tasks a text links to', () => {
  const TASKS = 'https://tasks.twake.test'
  const link = (boardId: string, key: string): string =>
    `${TASKS}/boards/${boardId}?task=${key}`

  it('reads the board and the key of a link to a task', () => {
    expect(taskLinksOf(`Look at ${link('b1', 'CHAT-12')}`, TASKS)).toEqual([
      { boardId: 'b1', key: 'CHAT-12', href: link('b1', 'CHAT-12') }
    ])
  })

  it('reads a link followed by punctuation or between brackets', () => {
    expect(
      taskLinksOf(`(${link('b1', 'CHAT-12')}), thanks.`, TASKS).map(
        ({ key }) => key
      )
    ).toEqual(['CHAT-12'])
    expect(
      taskLinksOf(`see ${link('b1', 'CHAT-13')}.`, TASKS).map(({ key }) => key)
    ).toEqual(['CHAT-13'])
  })

  it('finds nothing in a text without a link to a task', () => {
    expect(taskLinksOf('No link here', TASKS)).toEqual([])
    expect(
      taskLinksOf('See https://example.org/boards/b1?task=A-1', TASKS)
    ).toEqual([])
  })

  it.each([
    ['a board without a task', `${TASKS}/boards/b1`],
    ['a task without a board', `${TASKS}/boards?task=A-1`],
    ['an empty key', `${TASKS}/boards/b1?task=`],
    ['the home of Tasks', `${TASKS}/`],
    ['a task page that is no board', `${TASKS}/tasks/CHAT-1`]
  ])('shows no card for %s', (_, url) => {
    expect(taskLinksOf(`See ${url}`, TASKS)).toEqual([])
  })

  it.each([
    ['another site', 'https://example.org/boards/b1?task=A-1'],
    [
      'a host that only starts like Tasks',
      'https://tasks.twake.test.evil.test/boards/b1?task=A-1'
    ],
    [
      'a host that only ends like Tasks',
      'https://eviltasks.twake.test/boards/b1?task=A-1'
    ],
    ['Tasks in clear text', 'http://tasks.twake.test/boards/b1?task=A-1'],
    ['another port', 'https://tasks.twake.test:8443/boards/b1?task=A-1'],
    [
      'an address inside another address',
      'https://evil.test/https://tasks.twake.test/boards/b1?task=A-1'
    ]
  ])('never reads %s as a task of Tasks', (_, url) => {
    expect(
      taskLinksOf(`See ${url}`, TASKS).filter(
        ({ href }) => !href.startsWith(TASKS)
      )
    ).toEqual([])
    expect(taskLinksOf(`See ${url}`, TASKS)).toEqual([])
  })

  it('reads every link, in the order of the text, once each', () => {
    const text = `${link('b1', 'A-1')} then ${link('b2', 'B-2')} and ${link('b1', 'A-1')} again`

    expect(
      taskLinksOf(text, TASKS).map(({ boardId, key }) => `${boardId}/${key}`)
    ).toEqual(['b1/A-1', 'b2/B-2'])
  })

  it('keeps the first three links of a text', () => {
    const text = ['A-1', 'A-2', 'A-3', 'A-4', 'A-5']
      .map(key => link('b1', key))
      .join('\n')

    expect(taskLinksOf(text, TASKS).map(({ key }) => key)).toEqual([
      'A-1',
      'A-2',
      'A-3'
    ])
  })

  it('reads nothing without the address of Tasks', () => {
    expect(taskLinksOf(`See ${link('b1', 'A-1')}`, '')).toEqual([])
  })
})
