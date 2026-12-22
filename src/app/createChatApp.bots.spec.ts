import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryBotAccounts } from '@/test/fakes/InMemoryBotAccounts'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

import { createChatApp } from './createChatApp'

function build(
  botAccounts?: InMemoryBotAccounts
): ReturnType<typeof createChatApp> {
  return createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    ...(botAccounts && { botAccounts })
  })
}

describe('app.bots', () => {
  it('is null without a side service or a Twake SSO session', () => {
    expect(build().bots).toBeNull()
  })

  it('groups list, create, rename, issueAgentToken, requestSupervision, suspend and remove', async () => {
    const { bots } = build(new InMemoryBotAccounts())
    if (!bots) throw new Error('no bots')

    expect(Object.keys(bots).sort()).toEqual([
      'create',
      'fetchScopes',
      'issueAgentToken',
      'list',
      'remove',
      'rename',
      'requestSupervision',
      'saveScope',
      'suspend'
    ])
    const created = await bots.create({ name: 'Hermes' }, 'pointer')
    expect(created).toMatchObject({
      ok: true,
      userId: '@bot.alice.hermes:localhost'
    })
    expect(await bots.list()).toMatchObject({
      ok: true,
      bots: [{ name: 'Hermes' }]
    })
  })
})
