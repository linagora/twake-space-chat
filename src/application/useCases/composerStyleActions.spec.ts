import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import {
  makeFetchComposerStyle,
  makeSaveComposerStyle
} from './composerStyleActions'

/*
 * The composer of the account (need of Clément, 2026-11-13): the new one,
 * one row of tools under the field, unless the user chose the compact one;
 * each choice counted in the analytics.
 */

const PLACE = {
  source: 'dialog',
  viewportWidth: 1024,
  screenWidth: 1920
} as const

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

  // The fake follows the adapter (D446): MatrixAccountPrefs reads a style it
  // no longer knows as the new composer. No contract suite covers the account
  // preferences, so the case lives here, against the fake
  it('reads a classic left in the account by an older version as the new composer', async () => {
    const { ports, repository } = setup()
    repository.composerStyle = 'classic' as never

    expect(await makeFetchComposerStyle(ports)()).toBe('new')
  })

  it('is the compact composer once saved, and counts the choice', async () => {
    const { ports, analytics } = setup()

    const result = await makeSaveComposerStyle(ports)(
      'compact',
      'pointer',
      PLACE
    )

    expect(result).toEqual({ ok: true })
    expect(await makeFetchComposerStyle(ports)()).toBe('compact')
    expect(analytics.events).toContainEqual({
      name: 'composer_style_changed',
      style: 'compact',
      input: 'pointer',
      source: 'dialog',
      viewport: '769-1279',
      screen: '1680-up'
    })
  })

  it('is the new composer again once chosen back, and counts that too', async () => {
    const { ports, analytics } = setup()
    await makeSaveComposerStyle(ports)('compact', 'pointer', PLACE)

    await makeSaveComposerStyle(ports)('new', 'keyboard', {
      source: 'settings',
      viewportWidth: 1300,
      screenWidth: 700
    })

    expect(await makeFetchComposerStyle(ports)()).toBe('new')
    expect(analytics.events).toContainEqual({
      name: 'composer_style_changed',
      style: 'new',
      input: 'keyboard',
      source: 'settings',
      viewport: '1280-1679',
      screen: 'under-769'
    })
  })

  it('tells what the dialog preselected and whether the user kept it', async () => {
    const { ports, analytics } = setup()

    await makeSaveComposerStyle(ports)('compact', 'pointer', {
      ...PLACE,
      preselected: 'new',
      kept: false
    })

    expect(analytics.events).toContainEqual({
      name: 'composer_style_changed',
      style: 'compact',
      input: 'pointer',
      source: 'dialog',
      viewport: '769-1279',
      screen: '1680-up',
      preselected: 'new',
      kept: false
    })
  })

  it('tells kept when the user confirmed the preselection', async () => {
    const { ports, analytics } = setup()

    await makeSaveComposerStyle(ports)('new', 'pointer', {
      ...PLACE,
      preselected: 'new',
      kept: true
    })

    expect(analytics.events).toContainEqual(
      expect.objectContaining({
        name: 'composer_style_changed',
        preselected: 'new',
        kept: true
      })
    )
  })

  it('carries neither preselected nor kept for a choice made in the settings', async () => {
    const { ports, analytics } = setup()

    await makeSaveComposerStyle(ports)('compact', 'pointer', {
      source: 'settings',
      viewportWidth: 1300,
      screenWidth: 1920
    })

    const [event] = analytics.events.filter(
      e => e.name === 'composer_style_changed'
    )
    expect(Object.keys(event ?? {})).not.toContain('preselected')
    expect(Object.keys(event ?? {})).not.toContain('kept')
  })

  it('counts a save the server refused, with its error', async () => {
    const { ports, analytics, repository } = setup()
    repository.saveComposerStyle = () =>
      Promise.resolve({ ok: false, error: 'request_failed' })

    const result = await makeSaveComposerStyle(ports)(
      'compact',
      'pointer',
      PLACE
    )

    expect(result).toEqual({ ok: false, error: 'request_failed' })
    expect(analytics.events).toContainEqual({
      name: 'composer_style_failed',
      errorCode: 'request_failed'
    })
  })
})
