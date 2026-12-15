import { describeDriveShareReaderContract } from '@/application/ports/contracts/DriveShareReader.contract'

import { InMemoryDriveShareReader } from './InMemoryDriveShareReader'

describe('InMemoryDriveShareReader as DriveShareReader', () => {
  describeDriveShareReaderContract(() => {
    const stack = 'https://alice.twake.test'
    const file = {
      name: 'report.zip',
      isFolder: false,
      mime: 'application/x-zip-compressed',
      size: 5903137
    }
    const folder = { name: 'Photos', isFolder: true, mime: null, size: null }
    return Promise.resolve({
      port: new InMemoryDriveShareReader({
        [`${stack} FILE`]: file,
        [`${stack} DIR`]: folder
      }),
      file: { link: { stackUrl: stack, sharecode: 'FILE' }, summary: file },
      folder: { link: { stackUrl: stack, sharecode: 'DIR' }, summary: folder },
      unknown: { stackUrl: stack, sharecode: 'NOPE' }
    })
  })
})
