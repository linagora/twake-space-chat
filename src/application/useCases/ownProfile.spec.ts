import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type OwnProfile } from '@/application/ports/OwnProfile'

import { makeSaveOwnProfile } from './ownProfile'

describe('saveOwnProfile', () => {
  it('refuses a name past 100 characters without saving it (D351)', async () => {
    const saved: unknown[] = []
    const ownProfile: OwnProfile = {
      fetchEditable: () => Promise.resolve({ name: true, avatar: true }),
      fetchProfile: () => Promise.resolve({ name: null, avatarUrl: null }),
      saveProfile: changes => {
        saved.push(changes)
        return Promise.resolve({ ok: true })
      }
    }
    const save = makeSaveOwnProfile({
      ownProfile,
      analytics: new InMemoryAnalytics()
    })

    expect(await save({ name: 'x'.repeat(101) }, 'pointer')).toEqual({
      ok: false,
      error: 'name_too_long'
    })
    expect(await save({ name: 'x'.repeat(100) }, 'pointer')).toEqual({
      ok: true
    })
    expect(saved).toEqual([{ name: 'x'.repeat(100) }])
  })
})
