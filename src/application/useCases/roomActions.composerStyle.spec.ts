import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import { makeFetchComposerStyle, makeSaveComposerStyle } from './roomActions'

/*
 * The composer of the account (need of Clément, 2026-11-13): the new one,
 * one row of tools under the field, unless the user chose the classic one;
 * each choice counted in the analytics.
 */

const setup = (): {
  repository: InMemoryChatRepository
  analytics: InMemoryAnalytics
  ports: ReturnType<typeof chatPorts<InMemoryChatRepository>> & {
    analytics: InMemoryAnalytics
  }
} => {
  const repository = new InMemoryChatRepository({})
  const analytics = new InMemoryAnalytics()
  return {
    repository,
    analytics,
    ports: { ...chatPorts(repository), analytics }
  }
}

describe('the composer style of the account', () => {
  it('is the new composer before the user chose anything', async () => {
    const { ports } = setup()
    expect(await makeFetchComposerStyle(ports)()).toBe('new')
  })

  it('is the classic composer once saved, and counts the choice', async () => {
    const { ports, analytics } = setup()

    const result = await makeSaveComposerStyle(ports)('classic', 'pointer')

    expect(result).toEqual({ ok: true })
    expect(await makeFetchComposerStyle(ports)()).toBe('classic')
    expect(analytics.events).toContainEqual({
      name: 'composer_style_changed',
      style: 'classic',
      input: 'pointer'
    })
  })

  it('is the new composer again once chosen back, and counts that too', async () => {
    const { ports, analytics } = setup()
    await makeSaveComposerStyle(ports)('classic', 'pointer')

    await makeSaveComposerStyle(ports)('new', 'keyboard')

    expect(await makeFetchComposerStyle(ports)()).toBe('new')
    expect(analytics.events).toContainEqual({
      name: 'composer_style_changed',
      style: 'new',
      input: 'keyboard'
    })
  })

  it('counts a save the server refused, with its error', async () => {
    const { ports, analytics, repository } = setup()
    repository.saveComposerStyle = () =>
      Promise.resolve({ ok: false, error: 'request_failed' })

    const result = await makeSaveComposerStyle(ports)('classic', 'pointer')

    expect(result).toEqual({ ok: false, error: 'request_failed' })
    expect(analytics.events).toContainEqual({
      name: 'composer_style_failed',
      errorCode: 'request_failed'
    })
  })
})
