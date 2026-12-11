// « Discuss in Chat » from Twake Mail (contract C4): Mail starts the cozy
// intent SHARE on `io.cozy.mails` with `{ subject, from: { name?, email },
// date, excerpt, mailUrl }`; Chat posts one message in a room: the comment
// when there is one, a blank line, then the mail as a quote block.
import { mailShareText, parseMailShare } from './mailShare'
import { markdownToHtml } from './markdown'

const DATA = {
  subject: 'Quarterly report',
  from: { name: 'Alice Martin', email: 'alice@twake.app' },
  date: '2026-12-10T09:30:00.000Z',
  excerpt: 'The numbers are in.\nSee the attached sheet.',
  mailUrl: 'https://mail.twake.app/#/mailbox/inbox/42'
}

const share = (overrides: Record<string, unknown> = {}): never =>
  parseMailShare({ ...DATA, ...overrides }) as never

describe('parseMailShare', () => {
  it('reads what Twake Mail sends', () => {
    expect(parseMailShare(DATA)).toMatchObject({
      subject: 'Quarterly report',
      from: { email: 'alice@twake.app' },
      mailUrl: 'https://mail.twake.app/#/mailbox/inbox/42'
    })
  })

  it('accepts a sender without a name', () => {
    const parsed = parseMailShare({ ...DATA, from: { email: 'a@twake.app' } })

    expect(parsed?.from).toEqual({ name: null, email: 'a@twake.app' })
  })

  it.each([
    ['empty', ''],
    ['blank', '  \n '],
    ['not text', 42]
  ])('takes a sender whose name is %s as one without a name', (_kind, name) => {
    const parsed = parseMailShare({
      ...DATA,
      from: { name, email: 'a@twake.app' }
    })

    expect(parsed?.from).toEqual({ name: null, email: 'a@twake.app' })
  })

  it('accepts a link to a page in http as well as https', () => {
    expect(
      parseMailShare({ ...DATA, mailUrl: 'http://mail.twake.app/42' })?.mailUrl
    ).toBe('http://mail.twake.app/42')
  })

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['a string', 'Quarterly report'],
    ['an empty object', {}],
    ['no sender', { ...DATA, from: undefined }],
    ['a sender without e-mail', { ...DATA, from: { name: 'Alice' } }],
    ['an e-mail that is not one', { ...DATA, from: { email: 'alice' } }],
    ['an e-mail that is not text', { ...DATA, from: { email: 42 } }],
    ['no date', { ...DATA, date: undefined }],
    ['a date that is no date', { ...DATA, date: 'last Tuesday' }],
    ['no link to the mail', { ...DATA, mailUrl: undefined }],
    ['a link that runs a script', { ...DATA, mailUrl: 'javascript:alert(1)' }],
    ['a link that is no web page', { ...DATA, mailUrl: 'ftp://mail/42' }],
    ['a subject that is not text', { ...DATA, subject: 12 }],
    ['an excerpt that is not text', { ...DATA, excerpt: { html: '<b>x</b>' } }]
  ])('refuses %s, never throws', (_name, data) => {
    expect(() => parseMailShare(data)).not.toThrow()
    expect(parseMailShare(data)).toBeNull()
  })

  it('keeps a mail without subject or excerpt', () => {
    expect(parseMailShare({ ...DATA, subject: '', excerpt: '' })).not.toBeNull()
  })

  it('cuts an excerpt at 500 characters, the contract with Mail', () => {
    const parsed = parseMailShare({ ...DATA, excerpt: 'x'.repeat(2000) })

    expect(parsed?.excerpt.length).toBeLessThanOrEqual(500)
  })
})

describe('mailShareText', () => {
  it('quotes the sender, the subject, the day, the excerpt and a link « Open in Mail »', () => {
    const text = mailShareText(share(), '')

    expect(text).toContain('Alice Martin')
    expect(text).toContain('Quarterly report')
    expect(text).toContain('2026-12-10')
    expect(text).toContain('The numbers are in.')
    expect(text).toContain(
      '[Open in Mail](https://mail.twake.app/#/mailbox/inbox/42)'
    )
  })

  it('is a quote block from its first line to its last', () => {
    const lines = mailShareText(share(), '').split('\n')

    expect(lines.every(line => line.startsWith('>'))).toBe(true)
  })

  it('names the sender by e-mail when the mail has no name', () => {
    const text = mailShareText(share({ from: { email: 'a@twake.app' } }), '')

    expect(text.split('\n')[0]).toBe('> a@twake.app · 2026-12-10')
  })

  it('names the sender by e-mail too when the name is only blanks', () => {
    const text = mailShareText(
      share({ from: { name: '   ', email: 'a@twake.app' } }),
      ''
    )

    expect(text.split('\n')[0]).toBe('> a@twake.app · 2026-12-10')
  })

  it('puts the comment first, a blank line, then the quote: one message', () => {
    const text = mailShareText(share(), '  Can you look at this?  ')

    expect(text.startsWith('Can you look at this?\n\n>')).toBe(true)
  })

  it('leaves a blank comment out', () => {
    expect(mailShareText(share(), '   \n ').startsWith('>')).toBe(true)
  })

  it('keeps every line of the excerpt inside the quote, a heading or a quote of the mail too', () => {
    const text = mailShareText(
      share({ excerpt: 'one\n\n# not a heading\n> not a quote\n- not a list' }),
      'hi'
    )
    const quoted = text.split('\n').slice(2)

    expect(quoted.every(line => line.startsWith('>'))).toBe(true)
    expect(markdownToHtml(text)).not.toMatch(/<h[1-6]>|<ul>/)
  })

  it('gives the mail no formatting of its own: only « Open in Mail » is a link', () => {
    const text = mailShareText(
      share({
        subject: 'See [this](https://evil.test) *now*',
        excerpt: 'Click [here](https://evil.test/x) and **pay**',
        from: { name: '[Boss](https://evil.test/y)', email: 'a@twake.app' }
      }),
      ''
    )
    const html = markdownToHtml(text) ?? ''

    expect(html.match(/<a /g)).toHaveLength(1)
    expect(html).toContain('href="https://mail.twake.app/#/mailbox/inbox/42"')
    expect(html).not.toMatch(/<strong>|<em>/)
  })
})
