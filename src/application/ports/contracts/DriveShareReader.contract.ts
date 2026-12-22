import {
  type DriveShareReader,
  type DriveShareSummary
} from '@/application/ports/DriveShareReader'

interface ShareRef {
  stackUrl: string
  sharecode: string
}

export interface DriveShareReaderSubject {
  port: DriveShareReader
  file: { link: ShareRef; summary: DriveShareSummary }
  folder: { link: ShareRef; summary: DriveShareSummary }
  unknown: ShareRef
}

export function describeDriveShareReaderContract(
  make: () => Promise<DriveShareReaderSubject>
): void {
  let subject: DriveShareReaderSubject

  beforeEach(async () => {
    subject = await make()
  })

  it('reads the file of a share', async () => {
    expect(await subject.port.readShare(subject.file.link)).toEqual(
      subject.file.summary
    )
  })

  it('reads a share of a folder as a folder', async () => {
    const read = await subject.port.readShare(subject.folder.link)

    expect(read).toEqual(subject.folder.summary)
    expect(read?.isFolder).toBe(true)
  })

  it('says null, and does not fail, for a sharecode that is not there', async () => {
    expect(await subject.port.readShare(subject.unknown)).toBeNull()
  })

  it('does not take the sharecode of one stack for the same one on another', async () => {
    expect(
      await subject.port.readShare({
        stackUrl: 'https://other.twake.test',
        sharecode: subject.file.link.sharecode
      })
    ).toBeNull()
  })
}
