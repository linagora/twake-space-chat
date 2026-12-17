import { extractLinks } from '@/domain/sharedContent'
import { splitLinks } from '@/ds/RichText/linkify'

describe('web links', () => {
  it.each([
    'see https://twake.app/docs, and (http://a.b/c?d=1). Bye',
    'go to www.twake.app/docs.',
    'mail me@www.example.org or a.www.b.c, then www.x.io/(a)b)',
    'bare: facebook.com, linagora.com/path. and (bbc.co.uk)',
    'nothing here: me@example.com, report.pdf, README.md, 1.2.3'
  ])('are the same in the timeline and in the info: %s', text => {
    const drawn = splitLinks(text).flatMap(part =>
      typeof part === 'object' && 'href' in part ? [part.href] : []
    )
    expect(extractLinks(text)).toEqual(drawn)
  })

  it('leave the e-mails out of the Links tab', () => {
    expect(
      extractLinks(
        'write to bob.smith+x@linagora.com, ann@twake.test or https://user@host.com/x'
      )
    ).toEqual(['https://user@host.com/x'])
  })
})
