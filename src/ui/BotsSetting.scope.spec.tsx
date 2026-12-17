/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type BotAccount } from '@/domain/botAccount'
import { type BotScopes } from '@/domain/botScopes'
import { type Room } from '@/domain/room'
import { InMemoryBotAccounts } from '@/test/fakes/InMemoryBotAccounts'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { BotsSetting } from './BotsSetting'
import { ChatAppProvider } from './chatAppContext'

const HERMES: BotAccount = {
  userId: '@bot.alice.hermes:localhost',
  name: 'Hermes'
}
const ATLAS: BotAccount = {
  userId: '@bot.alice.atlas:localhost',
  name: 'Atlas'
}
const room = (id: string, name: string, more: Partial<Room> = {}): Room => ({
  id,
  name,
  kind: 'discussion',
  isSpace: false,
  postPowerLevel: 0,
  parentSpaceIds: [],
  ...more
})
const DESIGN = room('!design:localhost', 'Design')
const SALES = room('!sales:localhost', 'Sales')
const BOB = room('!bob:localhost', 'Bob', {
  kind: 'direct',
  directUserId: '@bob:localhost'
})

function setup(botScopes: BotScopes = {}): {
  repository: InMemoryChatRepository
  analytics: InMemoryAnalytics
} {
  Object.assign(navigator, {
    clipboard: { writeText: jest.fn().mockResolvedValue(undefined) }
  })
  const repository = new InMemoryChatRepository({ rooms: [DESIGN, SALES, BOB] })
  repository.botScopes = botScopes
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics,
    botAccounts: new InMemoryBotAccounts({ bots: [HERMES, ATLAS] })
  })
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ChatAppProvider
          value={{
            app,
            accountKey: '@alice:localhost',
            userId: '@alice:localhost'
          }}
        >
          {withToasts(
            <BotsSetting
              homeserverUrl="https://matrix.test"
              onSupervise={() => Promise.resolve({ ok: true as const })}
              onSignIn={() => Promise.resolve()}
            />
          )}
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  return { repository, analytics }
}

const rowOf = async (name: string): Promise<HTMLElement> => {
  const row = (await screen.findAllByRole('listitem')).find(item =>
    within(item).queryByText(name)
  )
  if (!row) throw new Error(`no row for ${name}`)
  return row
}

async function openChannels(name = 'Hermes'): Promise<HTMLElement> {
  fireEvent.click(
    within(await rowOf(name)).getByRole('button', { name: 'Channels' })
  )
  return screen.findByRole('dialog', { name: `Where may « ${name} » go?` })
}

const checkbox = (dialog: HTMLElement, name: string): HTMLInputElement =>
  within(dialog).getByRole('checkbox', { name }) as HTMLInputElement
const radio = (dialog: HTMLElement, name: string): HTMLInputElement =>
  within(dialog).getByRole('radio', { name }) as HTMLInputElement
const save = (dialog: HTMLElement): void => {
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
}
const closed = async (): Promise<void> => {
  await waitFor(() => {
    expect(screen.queryByRole('dialog', { name: /Where may/ })).toBeNull()
  })
}

describe('Settings › Bots, the scope line of a row', () => {
  it('says « All my rooms » for a bot with no limit', async () => {
    setup()

    expect(within(await rowOf('Hermes')).getByText('All my rooms')).toBeTruthy()
  })

  it('names the channels a limited bot may go to', async () => {
    setup({ [HERMES.userId]: { rooms: [DESIGN.id, SALES.id] } })

    expect(
      await within(await rowOf('Hermes')).findByText('Only in #Design, #Sales')
    ).toBeTruthy()
    expect(within(await rowOf('Atlas')).getByText('All my rooms')).toBeTruthy()
  })
})

describe('Settings › Bots, the channels dialog', () => {
  it('is titled with the bot, and lists the channels of the owner but no direct chat', async () => {
    setup()

    const dialog = await openChannels()

    expect(checkbox(dialog, 'Design')).toBeTruthy()
    expect(checkbox(dialog, 'Sales')).toBeTruthy()
    expect(within(dialog).queryByRole('checkbox', { name: 'Bob' })).toBeNull()
  })

  it('starts on « All my rooms » for a bot with no limit, and says « Every room you are in »', async () => {
    setup()

    const dialog = await openChannels()

    expect(radio(dialog, 'All my rooms').checked).toBe(true)
    expect(radio(dialog, 'Only these channels').checked).toBe(false)
    expect(within(dialog).getByText('Every room you are in')).toBeTruthy()
  })

  it('starts on « Only these channels », with the channels chosen ticked, for a limited bot', async () => {
    setup({ [HERMES.userId]: { rooms: [DESIGN.id, SALES.id] } })

    const dialog = await openChannels()

    expect(radio(dialog, 'Only these channels').checked).toBe(true)
    expect(checkbox(dialog, 'Design').checked).toBe(true)
    expect(checkbox(dialog, 'Sales').checked).toBe(true)
    expect(within(dialog).getByText('2 channels')).toBeTruthy()
  })

  it('switches to « Only these channels » by itself when a channel is checked', async () => {
    setup()
    const dialog = await openChannels()

    fireEvent.click(checkbox(dialog, 'Design'))

    expect(radio(dialog, 'Only these channels').checked).toBe(true)
    expect(radio(dialog, 'All my rooms').checked).toBe(false)
    expect(checkbox(dialog, 'Design').checked).toBe(true)
  })

  it('says « 1 channel » in the singular for one channel', async () => {
    setup()
    const dialog = await openChannels()

    fireEvent.click(checkbox(dialog, 'Design'))

    expect(within(dialog).getByText('1 channel')).toBeTruthy()
  })

  it('counts the channels chosen, and says the bot will go nowhere when none is', async () => {
    setup()
    const dialog = await openChannels()

    fireEvent.click(radio(dialog, 'Only these channels'))
    expect(within(dialog).getByText('The bot will go nowhere')).toBeTruthy()

    fireEvent.click(checkbox(dialog, 'Design'))
    fireEvent.click(checkbox(dialog, 'Sales'))
    expect(within(dialog).getByText('2 channels')).toBeTruthy()
  })

  it('offers a search of the channels under « Only these channels », and filters the list', async () => {
    setup()
    const dialog = await openChannels()
    fireEvent.click(radio(dialog, 'Only these channels'))

    fireEvent.change(
      within(dialog).getByRole('textbox', { name: 'Search your channels' }),
      { target: { value: 'des' } }
    )

    expect(checkbox(dialog, 'Design')).toBeTruthy()
    expect(within(dialog).queryByRole('checkbox', { name: 'Sales' })).toBeNull()
  })

  it('keeps a channel ticked when the search hides it', async () => {
    const { repository } = setup()
    const dialog = await openChannels()
    fireEvent.click(checkbox(dialog, 'Sales'))
    fireEvent.change(
      within(dialog).getByRole('textbox', { name: 'Search your channels' }),
      { target: { value: 'des' } }
    )

    save(dialog)

    await waitFor(() => {
      expect(repository.botScopes).toEqual({
        [HERMES.userId]: { rooms: [SALES.id] }
      })
    })
  })

  it('saves one channel chosen, beside the limits of the other bots, and closes', async () => {
    const { repository } = setup({ [ATLAS.userId]: { rooms: [SALES.id] } })
    const dialog = await openChannels()

    fireEvent.click(checkbox(dialog, 'Design'))
    save(dialog)

    await waitFor(() => {
      expect(repository.botScopes).toEqual({
        [ATLAS.userId]: { rooms: [SALES.id] },
        [HERMES.userId]: { rooms: [DESIGN.id] }
      })
    })
    await closed()
  })

  it('saves « Only these channels » with none ticked as a bot that enters nowhere', async () => {
    const { repository } = setup()
    const dialog = await openChannels()

    fireEvent.click(radio(dialog, 'Only these channels'))
    save(dialog)

    await waitFor(() => {
      expect(repository.botScopes).toEqual({ [HERMES.userId]: { rooms: [] } })
    })
  })

  it('removes the limit of the bot when « All my rooms » is chosen, and keeps the others', async () => {
    const { repository } = setup({
      [HERMES.userId]: { rooms: [DESIGN.id] },
      [ATLAS.userId]: { rooms: [SALES.id] }
    })
    const dialog = await openChannels()

    fireEvent.click(radio(dialog, 'All my rooms'))
    save(dialog)

    await waitFor(() => {
      expect(repository.botScopes).toEqual({
        [ATLAS.userId]: { rooms: [SALES.id] }
      })
    })
  })

  it('writes nothing on « Cancel »', async () => {
    const { repository, analytics } = setup()
    const spy = jest.spyOn(repository, 'saveBotScopes')
    const dialog = await openChannels()
    fireEvent.click(checkbox(dialog, 'Design'))

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    await closed()
    expect(spy).not.toHaveBeenCalled()
    expect(analytics.events).toEqual([])
  })

  it('says the save failed, stays open, and saves on a second try', async () => {
    const { repository, analytics } = setup()
    jest
      .spyOn(repository, 'saveBotScopes')
      .mockResolvedValueOnce({ ok: false, error: 'request_failed' })
    const dialog = await openChannels()
    fireEvent.click(checkbox(dialog, 'Design'))

    save(dialog)

    expect(await within(dialog).findByRole('alert')).toBeTruthy()
    expect(analytics.events).not.toContainEqual(
      expect.objectContaining({ name: 'bot_scope_saved' })
    )
    save(dialog)
    await waitFor(() => {
      expect(repository.botScopes).toEqual({
        [HERMES.userId]: { rooms: [DESIGN.id] }
      })
    })
  })
})

describe('Settings › Bots, the analytics of the channels', () => {
  it('sends bot_scope_saved with the number of channels', async () => {
    const { analytics } = setup()
    const dialog = await openChannels()
    fireEvent.click(checkbox(dialog, 'Design'))
    fireEvent.click(checkbox(dialog, 'Sales'))

    save(dialog)

    await waitFor(() => {
      expect(analytics.events).toContainEqual(
        expect.objectContaining({ name: 'bot_scope_saved', rooms: 2 })
      )
    })
    expect(JSON.stringify(analytics.events)).not.toContain(DESIGN.id)
  })

  it('sends bot_scope_saved with rooms null when the bot may go anywhere', async () => {
    const { analytics } = setup({ [HERMES.userId]: { rooms: [DESIGN.id] } })
    const dialog = await openChannels()
    fireEvent.click(radio(dialog, 'All my rooms'))

    save(dialog)

    await waitFor(() => {
      expect(analytics.events).toContainEqual(
        expect.objectContaining({ name: 'bot_scope_saved', rooms: null })
      )
    })
  })
})
