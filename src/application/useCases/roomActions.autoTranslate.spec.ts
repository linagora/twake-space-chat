import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import { makeFetchAutoTranslate, makeSaveAutoTranslate } from './roomActions'

/*
 * The automatic translation by the Scribe (2026-11-09): off by default, one
 * language when on, each change counted in the analytics.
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

describe('the automatic translation of received messages', () => {
  it('is off before the user chose anything', async () => {
    const { ports } = setup()
    expect(await makeFetchAutoTranslate(ports)()).toBeNull()
  })

  it('translates into the language saved, and counts the change', async () => {
    const { ports, analytics } = setup()

    const result = await makeSaveAutoTranslate(ports)(
      'translate-english',
      'pointer'
    )

    expect(result).toEqual({ ok: true })
    expect(await makeFetchAutoTranslate(ports)()).toBe('translate-english')
    expect(analytics.events).toContainEqual({
      name: 'auto_translate_changed',
      prompt: 'translate-english',
      input: 'pointer'
    })
  })

  it('is off again once turned off, and counts that too', async () => {
    const { ports, analytics } = setup()
    await makeSaveAutoTranslate(ports)('translate-french', 'pointer')

    await makeSaveAutoTranslate(ports)(null, 'keyboard')

    expect(await makeFetchAutoTranslate(ports)()).toBeNull()
    expect(analytics.events).toContainEqual({
      name: 'auto_translate_changed',
      prompt: null,
      input: 'keyboard'
    })
  })

  it('counts a save the server refused, with its error', async () => {
    const { ports, analytics, repository } = setup()
    repository.saveAutoTranslate = () =>
      Promise.resolve({ ok: false, error: 'request_failed' })

    const result = await makeSaveAutoTranslate(ports)(
      'translate-english',
      'pointer'
    )

    expect(result).toEqual({ ok: false, error: 'request_failed' })
    expect(analytics.events).toContainEqual({
      name: 'auto_translate_failed',
      errorCode: 'request_failed'
    })
  })
})
