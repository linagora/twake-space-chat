// A link to a public share of Twake Drive in a message
// (`https://<label>-drive.<domain>/public?sharecode=<code>`, or `/preview`):
// the text is written by anyone, so only a link on the domain of the
// configured Drive (`TWAKE_DRIVE_URL`, a template: its domain is its host
// without the first label) counts; the stack that is asked is the same host
// without `-drive`.
import { driveShareLinksOf } from './driveShare'

const TEMPLATE = 'https://{workplaceFqdn.localpart}.twake.linagora.com'
const LINK =
  'https://tprudentova-drive.twake.linagora.com/public?sharecode=IB2gFCiWHlzw#/'

describe('driveShareLinksOf', () => {
  it('reads the stack and the sharecode of a public share link', () => {
    expect(driveShareLinksOf(`Look ${LINK}`, TEMPLATE)).toEqual([
      {
        stackUrl: 'https://tprudentova.twake.linagora.com',
        sharecode: 'IB2gFCiWHlzw',
        href: LINK
      }
    ])
  })

  it('reads a /preview link and a link with a hash path', () => {
    const preview =
      'https://a-drive.twake.linagora.com/preview?sharecode=XYZ#/folder/abc'

    expect(driveShareLinksOf(preview, TEMPLATE)).toEqual([
      {
        stackUrl: 'https://a.twake.linagora.com',
        sharecode: 'XYZ',
        href: preview
      }
    ])
  })

  it('strips the punctuation that ends a sentence', () => {
    const [link] = driveShareLinksOf(
      'See https://a-drive.twake.linagora.com/public?sharecode=XYZ.',
      TEMPLATE
    )

    expect(link?.sharecode).toBe('XYZ')
    expect(link?.href).toBe(
      'https://a-drive.twake.linagora.com/public?sharecode=XYZ'
    )
  })

  it('reads the links in the order of the text, once each by stack and sharecode', () => {
    const a = 'https://a-drive.twake.linagora.com/public?sharecode=ONE'
    const b = 'https://b-drive.twake.linagora.com/public?sharecode=ONE'

    expect(
      driveShareLinksOf(`${b} ${a} ${a}#/ ${b}`, TEMPLATE).map(
        ({ stackUrl, sharecode }) => `${stackUrl} ${sharecode}`
      )
    ).toEqual([
      'https://b.twake.linagora.com ONE',
      'https://a.twake.linagora.com ONE'
    ])
  })

  it('gives three links at most', () => {
    const text = ['A', 'B', 'C', 'D']
      .map(
        code => `https://a-drive.twake.linagora.com/public?sharecode=${code}`
      )
      .join('\n')

    expect(driveShareLinksOf(text, TEMPLATE).map(l => l.sharecode)).toEqual([
      'A',
      'B',
      'C'
    ])
  })

  it.each([
    ['another domain', 'https://a-drive.twake.evil.test/public?sharecode=X'],
    [
      'a domain that only ends like Drive',
      'https://a-drive.eviltwake.linagora.com/public?sharecode=X'
    ],
    [
      'a domain that only starts like Drive',
      'https://a-drive.twake.linagora.com.evil.test/public?sharecode=X'
    ],
    ['no sharecode', 'https://a-drive.twake.linagora.com/public'],
    [
      'an empty sharecode',
      'https://a-drive.twake.linagora.com/public?sharecode='
    ],
    ['another path', 'https://a-drive.twake.linagora.com/files?sharecode=X'],
    [
      'a host that is not a drive',
      'https://a.twake.linagora.com/public?sharecode=X'
    ]
  ])('is no drive link: %s', (_, link) => {
    expect(driveShareLinksOf(`See ${link}`, TEMPLATE)).toEqual([])
  })

  it('reads nothing without the address of Drive', () => {
    expect(driveShareLinksOf(LINK, '')).toEqual([])
  })

  it('reads nothing in a text without a link', () => {
    expect(driveShareLinksOf('Nothing to see', TEMPLATE)).toEqual([])
  })
})
