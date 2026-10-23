import { extractLinks } from '@/domain/sharedContent'
import { splitLinks } from '@/ds/RichText/linkify'

// The Links tab and the timeline draw the same addresses
describe('web links', () => {
  it.each([
    'see https://twake.app/docs, and (http://a.b/c?d=1). Bye',
    'go to www.twake.app/docs.',
    'mail me@www.example.org or a.www.b.c, then www.x.io/(a)b)',
    'bare: facebook.com, linagora.com/path. and (bbc.co.uk)',
    'nothing here: me@example.com, @bob:example.com, report.pdf, README.md, 1.2.3'
  ])('are the same in the timeline and in the info: %s', text => {
    const drawn = splitLinks(text).flatMap(part =>
      typeof part === 'object' && 'href' in part ? [part.href] : []
    )
    expect(extractLinks(text)).toEqual(drawn)
  })
})
