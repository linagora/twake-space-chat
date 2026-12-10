import { type MatrixClient } from 'matrix-js-sdk'

import { mailShareText } from '@/domain/mailShare'

import { buildOutgoingContent } from './outgoingContent'

// DECISION.md D418: the message of a shared e-mail is a plain `m.text` with
// `formatted_body`; nothing custom (no `app.twake.*` key) is needed.
const client = {
  getRoom: () => null,
  getUserId: () => '@me:twake.app'
} as unknown as MatrixClient

const text = mailShareText(
  {
    subject: 'Quarterly report',
    from: { name: 'Alice Martin', email: 'alice@twake.app' },
    date: '2026-12-10T09:30:00.000Z',
    excerpt: 'The numbers are in.',
    mailUrl: 'https://mail.twake.app/#/mailbox/inbox/42'
  } as never,
  'FYI'
)

describe('the content of a shared e-mail', () => {
  const content = buildOutgoingContent(client, '!room:twake.app', text)

  it('is an m.text whose body is the text, and an HTML quote with the link to the mail', () => {
    expect(content.msgtype).toBe('m.text')
    expect(content.body).toBe(text)
    expect(content.format).toBe('org.matrix.custom.html')
    expect(content.formatted_body).toContain('<blockquote>')
    expect(content.formatted_body).toContain(
      '<a href="https://mail.twake.app/#/mailbox/inbox/42">Open in Mail</a>'
    )
  })

  it('carries no custom key and notifies nobody by name', () => {
    expect(Object.keys(content).sort()).toEqual(
      ['body', 'format', 'formatted_body', 'm.mentions', 'msgtype'].sort()
    )
    expect(content['m.mentions']).toEqual({})
  })
})
