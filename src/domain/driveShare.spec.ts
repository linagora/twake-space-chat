// A link to a public share of Twake Drive in a message
// (`https://<label>-drive.<domain>/public?sharecode=<code>`, or `/preview`):
// the text is written by anyone, so only a link on the domain of the
// configured Drive (`TWAKE_DRIVE_URL`, a template: its domain is its host
// without the first label) counts; the stack that is asked is the same host
// without `-drive`.
import { driveShareLinksOf, fileFamilyOf, fileTypeLabel } from './driveShare'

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

describe('fileTypeLabel', () => {
  it('shows the extension in upper case', () => {
    expect(fileTypeLabel('report.zip')).toBe('ZIP')
    expect(fileTypeLabel('Photo.JpG')).toBe('JPG')
  })

  it('keeps the last extension of a name with several dots', () => {
    expect(fileTypeLabel('archive.tar.gz')).toBe('GZ')
  })

  it('shows none for a name without extension', () => {
    expect(fileTypeLabel('README')).toBeNull()
    expect(fileTypeLabel('')).toBeNull()
  })

  it('shows none for a hidden file or a trailing dot', () => {
    expect(fileTypeLabel('.hidden')).toBeNull()
    expect(fileTypeLabel('a.')).toBeNull()
  })

  it('reads a one-letter name and extension', () => {
    expect(fileTypeLabel('a.b')).toBe('B')
  })
})

describe('fileFamilyOf', () => {
  it.each([
    ['application/zip', 'archive'],
    ['application/x-zip-compressed', 'archive'],
    ['application/vnd.rar', 'archive'],
    ['application/x-7z-compressed', 'archive'],
    ['application/x-tar', 'archive'],
    ['application/gzip', 'archive'],
    ['application/pdf', 'pdf'],
    ['image/png', 'image'],
    ['video/mp4', 'video'],
    ['audio/mpeg', 'audio'],
    [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'sheet'
    ],
    ['application/vnd.ms-excel', 'sheet'],
    ['text/csv', 'sheet'],
    [
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'slide'
    ],
    ['application/vnd.ms-powerpoint', 'slide'],
    [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text'
    ],
    ['application/msword', 'text'],
    ['text/plain', 'text']
  ])('tints %s as %s', (mime, family) => {
    expect(fileFamilyOf(mime, 'file')).toBe(family)
  })

  it('trusts the MIME over the extension', () => {
    expect(fileFamilyOf('image/png', 'a.zip')).toBe('image')
  })

  it.each([
    ['a.zip', 'archive'],
    ['a.rar', 'archive'],
    ['a.7z', 'archive'],
    ['a.tar', 'archive'],
    ['a.gz', 'archive'],
    ['a.pdf', 'pdf'],
    ['a.xls', 'sheet'],
    ['a.xlsx', 'sheet'],
    ['a.ods', 'sheet'],
    ['a.csv', 'sheet'],
    ['a.ppt', 'slide'],
    ['a.pptx', 'slide'],
    ['a.odp', 'slide'],
    ['a.doc', 'text'],
    ['a.docx', 'text'],
    ['a.odt', 'text'],
    ['a.txt', 'text'],
    ['a.md', 'text'],
    ['A.XLSX', 'sheet']
  ])('reads %s by its extension without a MIME type', (name, family) => {
    expect(fileFamilyOf(null, name)).toBe(family)
  })

  it('falls back on the extension when the MIME type is generic', () => {
    expect(fileFamilyOf('application/octet-stream', 'a.xlsx')).toBe('sheet')
    expect(fileFamilyOf('', 'a.pdf')).toBe('pdf')
  })

  it('is other for an unknown type and extension', () => {
    expect(fileFamilyOf(null, 'a.xyz')).toBe('other')
    expect(fileFamilyOf('application/octet-stream', 'README')).toBe('other')
    expect(fileFamilyOf(null, '')).toBe('other')
  })
})
