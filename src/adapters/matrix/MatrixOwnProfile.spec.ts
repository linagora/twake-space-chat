import { type MatrixClient } from 'matrix-js-sdk'

import { MatrixOwnProfile } from './MatrixOwnProfile'

function profileWith(capabilities: object | Error): {
  profile: MatrixOwnProfile
  sent: string[]
} {
  const sent: string[] = []
  // eslint-disable-next-line no-restricted-syntax -- a stub of the calls used
  const client = {
    getCapabilities: () =>
      capabilities instanceof Error
        ? Promise.reject(capabilities)
        : Promise.resolve(capabilities),
    setDisplayName: (name: string) => {
      sent.push(`name:${name}`)
      return Promise.resolve({})
    },
    setAvatarUrl: (url: string) => {
      sent.push(`avatar:${url}`)
      return Promise.resolve({})
    },
    uploadContent: () => Promise.resolve({ content_uri: 'mxc://s/new' })
  } as unknown as MatrixClient
  return { profile: new MatrixOwnProfile(client), sent }
}

describe('MatrixOwnProfile', () => {
  it('reads what the capabilities of the server forbid', async () => {
    const { profile } = profileWith({
      'm.set_displayname': { enabled: false }
    })
    expect(await profile.fetchEditable()).toEqual({ name: false, avatar: true })
  })

  it('forbids both when the capabilities cannot be read', async () => {
    const { profile } = profileWith(new Error('offline'))
    expect(await profile.fetchEditable()).toEqual({
      name: false,
      avatar: false
    })
  })

  it('saves the name, uploads then sets a picture, and removes it with an empty url', async () => {
    const { profile, sent } = profileWith({})
    const picture = {
      name: 'a.png',
      mimeType: 'image/png',
      data: new Uint8Array(2)
    }
    await profile.saveProfile({ name: 'Alice B', picture })
    await profile.saveProfile({ picture: null })
    expect(sent).toEqual(['name:Alice B', 'avatar:mxc://s/new', 'avatar:'])
  })
})
