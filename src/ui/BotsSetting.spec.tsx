/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type BotAccount } from '@/domain/botAccount'
import { resolvePx } from '@/test/cssPx'
import { InMemoryBotAccounts } from '@/test/fakes/InMemoryBotAccounts'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { BotsSetting } from './BotsSetting'
import { ChatAppProvider } from './chatAppContext'

const HOMESERVER = 'https://matrix.test'
const HERMES: BotAccount = {
  userId: '@bot.alice.hermes:localhost',
  name: 'Hermes'
}
const ATLAS: BotAccount = {
  userId: '@bot.alice.atlas:localhost',
  name: 'Atlas'
}
const writeText = jest.fn()

function setup(
  options: {
    bots?: BotAccount[]
    lang?: 'en' | 'fr'
    isPending?: boolean
    failsToList?: boolean
    needsSignIn?: boolean
    signIn?: () => Promise<void>
    supervise?: () => Promise<{ ok: true } | { ok: false; error: string }>
    onForget?: (userId: string) => Promise<void>
  } = {}
): {
  port: InMemoryBotAccounts
  analytics: InMemoryAnalytics
  onSupervise: jest.Mock
  onSignIn: jest.Mock
} {
  Object.assign(navigator, { clipboard: { writeText } })
  writeText.mockResolvedValue(undefined)
  const port = new InMemoryBotAccounts({ bots: options.bots ?? [] })
  if (options.isPending) {
    jest.spyOn(port, 'fetchBots').mockReturnValue(new Promise(() => undefined))
  }
  if (options.failsToList) port.failNext('request_failed')
  if (options.needsSignIn) port.failNext('signin_required')
  const onSignIn = jest.fn(options.signIn ?? (() => Promise.resolve()))
  const analytics = new InMemoryAnalytics()
  const onSupervise = jest.fn(
    options.supervise ?? (() => Promise.resolve({ ok: true as const }))
  )
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics,
    botAccounts: port
  })
  renderWithTheme(
    <I18nProvider lang={options.lang ?? 'en'}>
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
              homeserverUrl={HOMESERVER}
              onSupervise={onSupervise}
              onSignIn={onSignIn}
              onForget={options.onForget}
            />
          )}
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  return { port, analytics, onSupervise, onSignIn }
}

const rowOf = async (name: string): Promise<HTMLElement> => {
  const row = (await screen.findAllByRole('listitem')).find(item =>
    within(item).queryByText(name)
  )
  if (!row) throw new Error(`no row for ${name}`)
  return row
}
const isDisabled = (button: HTMLElement): boolean =>
  (button as HTMLButtonElement).disabled
const type = (
  label: string,
  value: string,
  scope: Pick<typeof screen, 'getByRole'> = screen
): void => {
  fireEvent.change(scope.getByRole('textbox', { name: label }), {
    target: { value }
  })
}

async function openCreate(): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole('button', { name: 'New bot' }))
  return screen.findByRole('dialog', { name: 'Create a bot' })
}

// The actions other than « Connect an agent » and « Channels » sit in the
// « … » menu of the row.
async function pickFromMenu(botName: string, item: string): Promise<void> {
  fireEvent.click(
    within(await rowOf(botName)).getByRole('button', {
      name: `More actions for ${botName}`
    })
  )
  fireEvent.click(
    await screen.findByRole('menuitem', { name: new RegExp(`^${item}`) })
  )
}

const tokenDialogName = (botName: string): string =>
  `Connect “${botName}” to your agent`

async function connect(botName = 'Hermes'): Promise<HTMLElement> {
  fireEvent.click(
    within(await rowOf(botName)).getByRole('button', {
      name: 'Connect an agent'
    })
  )
  return screen.findByRole('dialog', { name: tokenDialogName(botName) })
}

async function newTokenFromMenu(botName = 'Hermes'): Promise<HTMLElement> {
  await pickFromMenu(botName, 'New token')
  return screen.findByRole('dialog', { name: tokenDialogName(botName) })
}

async function closeTokenDialog(botName: string): Promise<void> {
  const dialog = await screen.findByRole('dialog', {
    name: tokenDialogName(botName)
  })
  fireEvent.click(
    within(dialog).getByRole('button', { name: "I've copied it" })
  )
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull()
  })
}

const anyTokenDialog = (): HTMLElement | null =>
  screen.queryByRole('dialog', { name: /to your agent/ })

describe('Settings › Bots, the list', () => {
  it('says the bots are loading', () => {
    setup({ isPending: true })

    expect(screen.getByRole('status').textContent).toContain(
      'Loading your bots'
    )
  })

  it('lists each bot of the owner with its name and its id', async () => {
    setup({ bots: [HERMES, ATLAS] })

    const row = await rowOf('Hermes')
    expect(within(row).getByText(HERMES.userId)).toBeTruthy()
    expect(within(await rowOf('Atlas')).getByText(ATLAS.userId)).toBeTruthy()
  })

  it('says there is no bot yet, and offers to create one', async () => {
    setup()

    expect(await screen.findByText('You have no bots yet.')).toBeTruthy()
    const create = screen.getByRole('button', { name: 'New bot' })
    expect(isDisabled(create)).toBe(false)
  })

  it('says the list could not load, and reads it again on « Retry »', async () => {
    setup({ bots: [HERMES], failsToList: true })

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Your bots could not be loaded.')
    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }))

    expect(await rowOf('Hermes')).toBeTruthy()
  })

  it('offers the controls in French', async () => {
    setup({ lang: 'fr' })

    expect(
      await screen.findByRole('button', { name: 'Nouveau bot' })
    ).toBeTruthy()
  })

  it('offers « Connect an agent » and « Channels » on a row, and the other actions in its « … » menu', async () => {
    setup({ bots: [HERMES] })

    const row = await rowOf('Hermes')
    expect(
      within(row).getByRole('button', { name: 'Connect an agent' })
    ).toBeTruthy()
    expect(within(row).getByRole('button', { name: 'Channels' })).toBeTruthy()
    for (const direct of [
      'Rename',
      'Suspend',
      'Delete',
      'Delete bot',
      'New token'
    ]) {
      expect(within(row).queryByRole('button', { name: direct })).toBeNull()
    }
    fireEvent.click(
      within(row).getByRole('button', { name: 'More actions for Hermes' })
    )
    for (const item of ['Rename', 'New token', 'Suspend', 'Delete bot']) {
      expect(
        await screen.findByRole('menuitem', { name: new RegExp(`^${item}`) })
      ).toBeTruthy()
    }
  })

  it('says in the menu that « New token » stops the old one', async () => {
    setup({ bots: [HERMES] })
    fireEvent.click(
      within(await rowOf('Hermes')).getByRole('button', {
        name: 'More actions for Hermes'
      })
    )

    const item = await screen.findByRole('menuitem', { name: /^New token/ })
    expect(item.textContent).toMatch(/old one/i)
  })

  it('says on each row where the bot may go: all the rooms of its owner by default', async () => {
    setup({ bots: [HERMES] })

    expect(within(await rowOf('Hermes')).getByText('All my rooms')).toBeTruthy()
  })
})

describe('Settings › Bots, creating a bot', () => {
  it('asks for the name alone: the user never types the identifier', async () => {
    setup()
    const dialog = await openCreate()

    expect(
      within(dialog).queryByRole('textbox', { name: 'Identifier' })
    ).toBeNull()
    expect(within(dialog).getAllByRole('textbox')).toHaveLength(1)
  })

  it('says in one sentence what a bot is', async () => {
    setup()
    const dialog = await openCreate()

    expect(within(dialog).getByText(/account for an AI agent/i)).toBeTruthy()
  })

  it('shows, read only under the name, the id the bot will get', async () => {
    setup()
    const dialog = await openCreate()

    type('Name', 'Éloïse Agent', within(dialog))

    expect(
      within(dialog).getByText('@bot.alice.eloise-agent:localhost')
    ).toBeTruthy()
    expect(within(dialog).getAllByRole('textbox')).toHaveLength(1)
  })

  it('shows the id with « bot » when the name has no letter nor digit', async () => {
    setup()
    const dialog = await openCreate()

    type('Name', '日本語', within(dialog))

    expect(within(dialog).getByText('@bot.alice.bot:localhost')).toBeTruthy()
  })

  it('creates the bot, hands its supervision credentials to onSupervise and lists it', async () => {
    const { onSupervise } = setup()
    const dialog = await openCreate()
    type('Name', 'Hermes Agent', within(dialog))

    fireEvent.click(within(dialog).getByRole('button', { name: 'Create' }))

    await waitFor(() => {
      expect(onSupervise).toHaveBeenCalledWith({
        userId: '@bot.alice.hermes-agent:localhost',
        accessToken: 'supervision-hermes-agent',
        deviceId: 'SUPERVISION'
      })
    })
    await closeTokenDialog('Hermes Agent')
    expect(await rowOf('Hermes Agent')).toBeTruthy()
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
  })

  it.each([
    ['an empty name', ''],
    ['a name of 49 characters', 'x'.repeat(49)]
  ])('does not let « Create » go with %s', async (_label, name) => {
    const { port } = setup()
    const create = jest.spyOn(port, 'createBot')
    const dialog = await openCreate()

    type('Name', name, within(dialog))

    const submit = within(dialog).getByRole('button', { name: 'Create' })
    expect(isDisabled(submit)).toBe(true)
    fireEvent.click(submit)
    expect(create).not.toHaveBeenCalled()
  })

  it('sends one request when « Create » is pressed twice', async () => {
    const { port, onSupervise } = setup()
    const create = jest.spyOn(port, 'createBot')
    const dialog = await openCreate()
    type('Name', 'Hermes', within(dialog))
    const submit = within(dialog).getByRole('button', { name: 'Create' })

    fireEvent.click(submit)
    fireEvent.click(submit)

    await waitFor(() => {
      expect(onSupervise).toHaveBeenCalledTimes(1)
    })
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('closes on « Cancel » without creating anything', async () => {
    const { port, onSupervise } = setup()
    const create = jest.spyOn(port, 'createBot')
    const dialog = await openCreate()
    type('Name', 'Hermes', within(dialog))

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(create).not.toHaveBeenCalled()
    expect(onSupervise).not.toHaveBeenCalled()
  })

  it('takes the next free identifier when the one of the name is taken', async () => {
    const { onSupervise } = setup({ bots: [HERMES] })
    const dialog = await openCreate()
    type('Name', 'Hermes', within(dialog))

    fireEvent.click(within(dialog).getByRole('button', { name: 'Create' }))

    await waitFor(() => {
      expect(onSupervise).toHaveBeenCalledWith(
        expect.objectContaining({ userId: '@bot.alice.hermes-2:localhost' })
      )
    })
    await closeTokenDialog('Hermes')
    expect(await rowOf('Hermes')).toBeTruthy()
  })

  it('says a failed creation can be tried again', async () => {
    const { port } = setup()
    const dialog = await openCreate()
    type('Name', 'Hermes', within(dialog))
    port.failNext('request_failed')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Create' }))

    expect((await within(dialog).findByRole('alert')).textContent).toContain(
      'Not done. Try again.'
    )
  })

  it('disables « New bot » at 5 bots, and says why', async () => {
    setup({
      bots: ['a1', 'b2', 'c3', 'd4', 'e5'].map(slug => ({
        userId: `@bot.alice.${slug}:localhost`,
        name: `Bot ${slug}`
      }))
    })

    await rowOf('Bot a1')
    const create = screen.getByRole('button', { name: 'New bot' })
    expect(isDisabled(create)).toBe(true)
    expect(
      screen.getByText(
        'You can have 5 bots at most. Delete one to create another.'
      )
    ).toBeTruthy()
  })

  it('offers « New bot » again once a bot of the 5 is deleted', async () => {
    setup({
      bots: ['a1', 'b2', 'c3', 'd4', 'e5'].map(slug => ({
        userId: `@bot.alice.${slug}:localhost`,
        name: `Bot ${slug}`
      }))
    })
    await pickFromMenu('Bot a1', 'Delete bot')
    const confirm = await screen.findByRole('dialog', {
      name: 'Delete this bot?'
    })
    fireEvent.click(within(confirm).getByRole('button', { name: 'Delete' }))

    await waitFor(() => {
      expect(isDisabled(screen.getByRole('button', { name: 'New bot' }))).toBe(
        false
      )
    })
  })
})

describe('Settings › Bots, without a sign-in at the Twake SSO', () => {
  it('asks to sign in, not « could not be loaded », and offers « Sign in »', async () => {
    setup({ needsSignIn: true })

    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toMatch(/sign in/i)
    expect(screen.queryByText('Your bots could not be loaded.')).toBeNull()
  })

  it('runs the sign-in on « Sign in », then lists the bots', async () => {
    const { onSignIn } = setup({ needsSignIn: true, bots: [HERMES] })

    fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }))

    expect(await rowOf('Hermes')).toBeTruthy()
    expect(onSignIn).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'Sign in' })).toBeNull()
  })

  it('stays on the message, with the button, when the popup is closed', async () => {
    const { onSignIn } = setup({
      needsSignIn: true,
      bots: [HERMES],
      signIn: () => Promise.reject(new Error('popup_closed'))
    })

    fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }))

    await waitFor(() => {
      expect(onSignIn).toHaveBeenCalledTimes(1)
    })
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeTruthy()
    expect(screen.queryByText('Hermes')).toBeNull()
  })

  it('says it in French', async () => {
    setup({ needsSignIn: true, lang: 'fr' })

    expect(
      await screen.findByRole('button', { name: 'Se connecter' })
    ).toBeTruthy()
  })
})

describe('Settings › Bots, the token of the agent', () => {
  const issue = connect

  it('opens a dialog titled with the bot, on the « .env file » tab, with the three lines and a warning that it is shown once', async () => {
    setup({ bots: [HERMES] })

    const panel = await issue()

    expect(
      within(panel)
        .getByRole('tab', { name: '.env file' })
        .getAttribute('aria-selected')
    ).toBe('true')
    const text = panel.textContent
    expect(text).toContain(`MATRIX_HOMESERVER=${HOMESERVER}`)
    expect(text).toContain(`MATRIX_USER_ID=${HERMES.userId}`)
    expect(text).toContain('MATRIX_ACCESS_TOKEN=agent-token-1')
    expect(within(panel).getByText(/only time/i)).toBeTruthy()
    expect(within(panel).getByText(/New token/)).toBeTruthy()
  })

  it('shows the token alone on the « Token only » tab', async () => {
    setup({ bots: [HERMES] })
    const panel = await issue()

    fireEvent.click(within(panel).getByRole('tab', { name: 'Token only' }))

    expect(within(panel).getByText('agent-token-1')).toBeTruthy()
    expect(panel.textContent).not.toContain('MATRIX_USER_ID=')
  })

  it('has no inline panel, no « Regenerate » and no « Done »', async () => {
    setup({ bots: [HERMES] })
    const panel = await issue()

    expect(screen.queryByRole('region', { name: /token/i })).toBeNull()
    for (const gone of [
      'Regenerate',
      'Done',
      'Copy token',
      'Copy environment'
    ]) {
      expect(within(panel).queryByRole('button', { name: gone })).toBeNull()
    }
  })

  it('copies the token with the one « Copy » button of the « Token only » tab, and tracks it without the token', async () => {
    const { analytics } = setup({ bots: [HERMES] })
    const panel = await issue()
    fireEvent.click(within(panel).getByRole('tab', { name: 'Token only' }))

    fireEvent.click(within(panel).getByRole('button', { name: 'Copy' }))

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith('agent-token-1')
    })
    expect(analytics.events).toContainEqual({
      name: 'bot_token_copied',
      what: 'token',
      input: 'pointer'
    })
    expect(JSON.stringify(analytics.events)).not.toContain('agent-token-1')
  })

  it('copies the three environment lines as one block with « Copy » on the « .env file » tab', async () => {
    const { analytics } = setup({ bots: [HERMES] })
    const panel = await issue()

    expect(within(panel).getAllByRole('button', { name: 'Copy' })).toHaveLength(
      1
    )
    fireEvent.click(within(panel).getByRole('button', { name: 'Copy' }))

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        [
          `MATRIX_HOMESERVER=${HOMESERVER}`,
          `MATRIX_USER_ID=${HERMES.userId}`,
          'MATRIX_ACCESS_TOKEN=agent-token-1'
        ].join('\n')
      )
    })
    expect(analytics.events).toContainEqual({
      name: 'bot_token_copied',
      what: 'environment',
      input: 'pointer'
    })
  })

  it("shows the token once: « I've copied it » closes the dialog, and nothing brings the token back", async () => {
    const { port } = setup({ bots: [HERMES, ATLAS] })
    const issued = jest.spyOn(port, 'issueAgentToken')
    const panel = await issue()

    fireEvent.click(
      within(panel).getByRole('button', { name: "I've copied it" })
    )

    await waitFor(() => {
      expect(anyTokenDialog()).toBeNull()
    })
    expect(screen.queryByText(/agent-token-1/)).toBeNull()
    await pickFromMenu('Atlas', 'Rename')
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: 'Cancel'
      })
    )
    expect(screen.queryByText(/agent-token-1/)).toBeNull()
    expect(issued).toHaveBeenCalledTimes(1)
  })

  it('replaces the token with « New token » of the menu: the new one shows, the old one is gone', async () => {
    setup({ bots: [HERMES] })
    const first = await issue()
    fireEvent.click(
      within(first).getByRole('button', { name: "I've copied it" })
    )
    await waitFor(() => {
      expect(anyTokenDialog()).toBeNull()
    })

    const second = await newTokenFromMenu()

    expect(second.textContent).toContain('MATRIX_ACCESS_TOKEN=agent-token-2')
    expect(screen.queryByText(/agent-token-1/)).toBeNull()
  })

  it('says a refused token can be asked again, and shows none', async () => {
    const { port } = setup({ bots: [HERMES] })
    await rowOf('Hermes')
    port.failNext('rate_limited')

    fireEvent.click(
      within(await rowOf('Hermes')).getByRole('button', {
        name: 'Connect an agent'
      })
    )

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Too many requests. Try again in a moment.'
    )
    expect(anyTokenDialog()).toBeNull()
  })

  it('offers no token for a bot while its dialog is open: neither « Connect an agent » nor « New token »', async () => {
    setup({ bots: [HERMES, ATLAS] })
    await issue()

    // the dialog is modal: read the rows behind it too
    const offers = screen.queryAllByRole('button', {
      name: 'Connect an agent',
      hidden: true
    })
    expect(offers).toHaveLength(1)
    expect(
      within(offers[0]?.closest('li') as HTMLElement).getByText('Atlas')
    ).toBeTruthy()
    expect(
      screen.queryByRole('region', { name: 'Agent token', hidden: true })
    ).toBeNull()
  })

  it('offers them again once the dialog is closed', async () => {
    setup({ bots: [HERMES] })
    const panel = await issue()

    fireEvent.click(
      within(panel).getByRole('button', { name: "I've copied it" })
    )

    await waitFor(() => {
      expect(anyTokenDialog()).toBeNull()
    })
    expect(
      within(await rowOf('Hermes')).getByRole('button', {
        name: 'Connect an agent'
      })
    ).toBeTruthy()
  })
})

describe('Settings › Bots, a bot the side service suspended', () => {
  const SUSPENDED: BotAccount = {
    ...HERMES,
    status: 'suspended',
    suspendedReason: 'unknown_device'
  }

  it('labels it « Suspended », and labels no active bot', async () => {
    setup({ bots: [SUSPENDED, ATLAS] })

    const row = await rowOf('Hermes')
    expect(within(row).getByText('Suspended')).toBeTruthy()
    expect(within(await rowOf('Atlas')).queryByText('Suspended')).toBeNull()
  })

  it.each([
    [
      'unknown_device' as const,
      'Its devices changed without you: its agent was disconnected.'
    ],
    [
      'identity_changed' as const,
      'Its identity changed without you: its agent was disconnected.'
    ],
    [
      'backup_changed' as const,
      'Its key backup changed without you: its agent was disconnected.'
    ]
  ])('says why, for %s', async (suspendedReason, sentence) => {
    setup({ bots: [{ ...SUSPENDED, suspendedReason }] })

    expect(within(await rowOf('Hermes')).getByText(sentence)).toBeTruthy()
  })

  it('still offers « Connect an agent »', async () => {
    setup({ bots: [SUSPENDED] })

    const give = within(await rowOf('Hermes')).getByRole('button', {
      name: 'Connect an agent'
    })
    expect(isDisabled(give)).toBe(false)
  })

  it('gives a new token, and the bot is no longer suspended once it is', async () => {
    setup({ bots: [SUSPENDED] })
    await newTokenFromMenu()

    await waitFor(() => {
      expect(
        within(screen.getByRole('listitem', { hidden: true })).queryByText(
          'Suspended'
        )
      ).toBeNull()
    })
  })

  it('says the encryption of the bot is not ready when the token is refused (409)', async () => {
    const { port } = setup({ bots: [HERMES] })
    await rowOf('Hermes')
    port.failNext('identity_not_ready')

    fireEvent.click(
      within(await rowOf('Hermes')).getByRole('button', {
        name: 'Connect an agent'
      })
    )

    expect((await screen.findByRole('alert')).textContent).toContain(
      'The encryption of this bot is not ready yet. Try again in a moment.'
    )
    expect(anyTokenDialog()).toBeNull()
  })

  it('says it in French: « Suspendu », and the encryption not ready', async () => {
    const { port } = setup({ bots: [SUSPENDED], lang: 'fr' })
    expect(within(await rowOf('Hermes')).getByText('Suspendu')).toBeTruthy()
    expect(
      within(await rowOf('Hermes')).getByText(
        /ses appareils ont changé sans vous/i
      )
    ).toBeTruthy()
    port.failNext('identity_not_ready')

    fireEvent.click(
      within(await rowOf('Hermes')).getByRole('button', {
        name: /Connecter un agent/
      })
    )

    expect((await screen.findByRole('alert')).textContent).toMatch(
      /pas encore prêt/
    )
  })
})

describe('Settings › Bots, suspend, rename, delete', () => {
  it('suspends the agent of a bot, and says so', async () => {
    const { port, analytics } = setup({ bots: [HERMES] })
    const suspend = jest.spyOn(port, 'suspendBot')

    await pickFromMenu('Hermes', 'Suspend')

    await waitFor(() => {
      expect(suspend).toHaveBeenCalledWith(HERMES.userId)
    })
    expect((await screen.findByRole('status')).textContent).toMatch(
      /suspended/i
    )
    expect(analytics.events).toContainEqual({
      name: 'bot_suspended',
      input: 'pointer'
    })
  })

  it('says a failed action can be tried again', async () => {
    const { port } = setup({ bots: [HERMES] })
    await rowOf('Hermes')
    port.failNext('request_failed')

    await pickFromMenu('Hermes', 'Suspend')

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Not done. Try again.'
    )
  })

  it('renames a bot from a dialog that starts on its name', async () => {
    setup({ bots: [HERMES] })
    await pickFromMenu('Hermes', 'Rename')
    const dialog = await screen.findByRole('dialog', { name: 'Rename the bot' })
    const field = within(dialog).getByRole('textbox', { name: 'Name' })
    expect((field as HTMLInputElement).value).toBe('Hermes')

    type('Name', 'Hermes 2', within(dialog))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    expect(await rowOf('Hermes 2')).toBeTruthy()
    expect(screen.queryByText('Hermes')).toBeNull()
  })

  it('does not save an empty name, or one of 49 characters', async () => {
    const { port } = setup({ bots: [HERMES] })
    const rename = jest.spyOn(port, 'renameBot')
    await pickFromMenu('Hermes', 'Rename')
    const dialog = await screen.findByRole('dialog', { name: 'Rename the bot' })

    for (const value of ['', 'x'.repeat(49)]) {
      type('Name', value, within(dialog))
      const save = within(dialog).getByRole('button', { name: 'Save' })
      expect(isDisabled(save)).toBe(true)
    }
    expect(rename).not.toHaveBeenCalled()
  })

  it('sends one request when « Save » is pressed twice', async () => {
    const { port } = setup({ bots: [HERMES] })
    const rename = jest.spyOn(port, 'renameBot')
    await pickFromMenu('Hermes', 'Rename')
    const dialog = await screen.findByRole('dialog', { name: 'Rename the bot' })
    type('Name', 'Hermes 2', within(dialog))
    const save = within(dialog).getByRole('button', { name: 'Save' })

    fireEvent.click(save)
    fireEvent.click(save)

    expect(await rowOf('Hermes 2')).toBeTruthy()
    expect(rename).toHaveBeenCalledTimes(1)
  })

  it('asks before deleting, and « Cancel » keeps the bot', async () => {
    const { port } = setup({ bots: [HERMES] })
    const remove = jest.spyOn(port, 'removeBot')
    await pickFromMenu('Hermes', 'Delete bot')

    const dialog = await screen.findByRole('dialog', {
      name: 'Delete this bot?'
    })
    expect(dialog.textContent).toContain('Hermes')
    expect(remove).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(remove).not.toHaveBeenCalled()
    expect(await rowOf('Hermes')).toBeTruthy()
  })

  it('deletes the bot once confirmed', async () => {
    const { port, analytics } = setup({ bots: [HERMES, ATLAS] })
    await pickFromMenu('Hermes', 'Delete bot')
    const dialog = await screen.findByRole('dialog', {
      name: 'Delete this bot?'
    })

    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))

    await waitFor(() => {
      expect(screen.queryByText(HERMES.userId)).toBeNull()
    })
    expect(await rowOf('Atlas')).toBeTruthy()
    expect(await port.fetchBots()).toEqual({ ok: true, bots: [ATLAS] })
    expect(analytics.events).toContainEqual({
      name: 'bot_removed',
      input: 'pointer'
    })
  })
})

describe('Settings › Bots, deleting a bot stops its client first', () => {
  const confirmDelete = async (): Promise<void> => {
    await pickFromMenu('Hermes', 'Delete bot')
    const dialog = await screen.findByRole('dialog', {
      name: 'Delete this bot?'
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
  }

  it('forgets the bot on the page before the server removes it', async () => {
    const order: string[] = []
    const onForget = jest.fn((userId: string) => {
      order.push(`forget ${userId}`)
      return Promise.resolve()
    })
    const { port } = setup({ bots: [HERMES], onForget })
    const remove = port.removeBot.bind(port)
    jest.spyOn(port, 'removeBot').mockImplementation(async (...args) => {
      order.push('remove')
      return remove(...args)
    })

    await confirmDelete()

    await waitFor(() => {
      expect(order).toEqual([`forget ${HERMES.userId}`, 'remove'])
    })
  })

  it('says the delete can be tried again when the server refuses it', async () => {
    const { port } = setup({
      bots: [HERMES],
      onForget: () => Promise.resolve()
    })
    await rowOf('Hermes')
    port.failNext('request_failed')

    await confirmDelete()

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Not done. Try again.'
    )
  })
})

describe('Settings › Bots, the identity of a new bot', () => {
  const create = async (): Promise<void> => {
    const dialog = await openCreate()
    type('Name', 'Hermes Agent', within(dialog))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create' }))
  }

  it('asks for the agent token once the supervision answered ok, and shows it', async () => {
    const { port } = setup()
    const issue = jest.spyOn(port, 'issueAgentToken')

    await create()

    expect(
      await screen.findByRole('dialog', {
        name: tokenDialogName('Hermes Agent')
      })
    ).toBeTruthy()
    expect(issue).toHaveBeenCalledTimes(1)
    expect(issue).toHaveBeenCalledWith('@bot.alice.hermes-agent:localhost', {
      identityReady: true
    })
  })

  it('asks for nothing while the supervision has not answered', async () => {
    let answer: (result: { ok: true }) => void = () => undefined
    const { port, onSupervise } = setup({
      supervise: () =>
        new Promise(resolve => {
          answer = resolve
        })
    })
    const issue = jest.spyOn(port, 'issueAgentToken')

    await create()
    await waitFor(() => {
      expect(onSupervise).toHaveBeenCalled()
    })
    await new Promise(resolve => setTimeout(resolve, 50))

    expect(issue).not.toHaveBeenCalled()
    expect(anyTokenDialog()).toBeNull()
    answer({ ok: true })
    expect(
      await screen.findByRole('dialog', {
        name: tokenDialogName('Hermes Agent')
      })
    ).toBeTruthy()
  })

  it('shows an error with « Retry » when the supervision failed, and never asks for the token', async () => {
    const { port } = setup({
      supervise: () => Promise.resolve({ ok: false, error: 'identity_failed' })
    })
    const issue = jest.spyOn(port, 'issueAgentToken')

    await create()

    const alert = await screen.findByRole('alert')
    expect(within(alert).getByRole('button', { name: 'Retry' })).toBeTruthy()
    expect(issue).not.toHaveBeenCalled()
    expect(anyTokenDialog()).toBeNull()
  })

  it('supervises again on « Retry », then asks for the token', async () => {
    const answers = [
      Promise.resolve({ ok: false as const, error: 'identity_failed' }),
      Promise.resolve({ ok: true as const })
    ]
    const { port, onSupervise } = setup({
      supervise: () => answers.shift() ?? Promise.resolve({ ok: true })
    })
    const issue = jest.spyOn(port, 'issueAgentToken')
    await create()
    const alert = await screen.findByRole('alert')

    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }))

    expect(
      await screen.findByRole('dialog', {
        name: tokenDialogName('Hermes Agent')
      })
    ).toBeTruthy()
    expect(onSupervise).toHaveBeenCalledTimes(2)
    expect(onSupervise.mock.calls[1]).toEqual(onSupervise.mock.calls[0])
    expect(issue).toHaveBeenCalledTimes(1)
  })
})

describe('Settings › Bots, the token of a bot that already exists', () => {
  const give = async (): Promise<void> => {
    const row = await rowOf('Hermes')
    fireEvent.click(
      within(row).getByRole('button', { name: 'Connect an agent' })
    )
  }

  it('does the same from « New token » of the menu', async () => {
    const { onSupervise } = setup({ bots: [HERMES] })

    expect(await newTokenFromMenu()).toBeTruthy()
    expect(onSupervise).toHaveBeenCalledTimes(1)
  })

  it('supervises the bot first, then asks for the token and shows it', async () => {
    const { port, onSupervise } = setup({ bots: [HERMES] })
    const issue = jest.spyOn(port, 'issueAgentToken')

    await give()

    expect(
      await screen.findByRole('dialog', { name: tokenDialogName('Hermes') })
    ).toBeTruthy()
    expect(onSupervise).toHaveBeenCalledTimes(1)
    expect(onSupervise).toHaveBeenCalledWith(
      expect.objectContaining({ userId: HERMES.userId })
    )
    expect(issue).toHaveBeenCalledWith(HERMES.userId, { identityReady: true })
    expect(onSupervise.mock.invocationCallOrder[0]).toBeLessThan(
      issue.mock.invocationCallOrder[0] ?? 0
    )
  })

  it('asks for no token while the supervision has not answered', async () => {
    let answer: (result: { ok: true }) => void = () => undefined
    const { port, onSupervise } = setup({
      bots: [HERMES],
      supervise: () =>
        new Promise(resolve => {
          answer = resolve
        })
    })
    const issue = jest.spyOn(port, 'issueAgentToken')

    await give()
    await waitFor(() => {
      expect(onSupervise).toHaveBeenCalled()
    })
    await new Promise(resolve => setTimeout(resolve, 50))

    expect(issue).not.toHaveBeenCalled()
    answer({ ok: true })
    expect(
      await screen.findByRole('dialog', { name: tokenDialogName('Hermes') })
    ).toBeTruthy()
  })

  it('shows an error with « Retry » when the supervision failed, and asks for no token', async () => {
    const { port } = setup({
      bots: [HERMES],
      supervise: () => Promise.resolve({ ok: false, error: 'identity_failed' })
    })
    const issue = jest.spyOn(port, 'issueAgentToken')

    await give()

    const alert = await screen.findByRole('alert')
    expect(within(alert).getByRole('button', { name: 'Retry' })).toBeTruthy()
    expect(issue).not.toHaveBeenCalled()
  })
})

describe('Settings › Bots, a bot not supervised in this browser', () => {
  it('says to open it where it was created, with no « Retry », and asks for no token', async () => {
    const { port } = setup({
      bots: [HERMES],
      supervise: () =>
        Promise.resolve({ ok: false, error: 'not_supervised_here' })
    })
    const issue = jest.spyOn(port, 'issueAgentToken')

    const row = await rowOf('Hermes')
    fireEvent.click(
      within(row).getByRole('button', { name: 'Connect an agent' })
    )

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain(
      'Open this bot from the browser where you created it'
    )
    expect(within(alert).queryByRole('button', { name: 'Retry' })).toBeNull()
    expect(issue).not.toHaveBeenCalled()
  })
})

describe('Settings › Bots, the spacing of a row', () => {
  const gapOf = (element: HTMLElement | null): number =>
    element ? resolvePx(element, getComputedStyle(element).gap) : 0

  it('keeps the name of a bot apart from its buttons, and the buttons apart from each other', async () => {
    setup({ bots: [HERMES] })
    const row = await rowOf('Hermes')
    const buttons = within(row).getByRole('button', {
      name: 'Connect an agent'
    }).parentElement

    expect(gapOf(row)).toBeGreaterThan(0)
    expect(gapOf(buttons)).toBeGreaterThan(0)
  })
})

describe('Settings › Bots, when the call itself goes wrong', () => {
  const giveToken = async (): Promise<void> => {
    fireEvent.click(
      within(await rowOf('Hermes')).getByRole('button', {
        name: 'Connect an agent'
      })
    )
  }
  const unhandled: unknown[] = []
  const onUnhandled = (reason: unknown): void => {
    unhandled.push(reason)
  }
  beforeEach(() => {
    unhandled.length = 0
    process.on('unhandledRejection', onUnhandled)
  })
  afterEach(() => {
    process.off('unhandledRejection', onUnhandled)
  })
  const flush = (): Promise<void> =>
    new Promise(resolve => setTimeout(resolve, 20))

  it('says « Not done » and offers the token again when the adapter rejects while giving it', async () => {
    const { port } = setup({ bots: [HERMES] })
    jest.spyOn(port, 'issueAgentToken').mockRejectedValue(new Error('boom'))

    await giveToken()

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Not done. Try again.'
    )
    expect(
      isDisabled(
        within(await rowOf('Hermes')).getByRole('button', {
          name: 'Connect an agent'
        })
      )
    ).toBe(false)
    await flush()
    expect(unhandled).toEqual([])
  })

  it('disables « Connect an agent » while the token is being issued', async () => {
    const { port } = setup({ bots: [HERMES] })
    jest
      .spyOn(port, 'issueAgentToken')
      .mockReturnValue(new Promise(() => undefined))

    await giveToken()

    await waitFor(() => {
      expect(
        isDisabled(
          within(screen.getByRole('listitem')).getByRole('button', {
            name: 'Connect an agent'
          })
        )
      ).toBe(true)
    })
  })

  it('says « Not done » when the adapter rejects while suspending', async () => {
    const { port } = setup({ bots: [HERMES] })
    jest.spyOn(port, 'suspendBot').mockRejectedValue(new Error('boom'))

    await pickFromMenu('Hermes', 'Suspend')

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Not done. Try again.'
    )
    await flush()
    expect(unhandled).toEqual([])
  })

  it('reads the list again after « Suspend », as after a token', async () => {
    const { port } = setup({ bots: [HERMES] })
    const list = jest.spyOn(port, 'fetchBots')
    await rowOf('Hermes')
    const before = list.mock.calls.length

    await pickFromMenu('Hermes', 'Suspend')

    await waitFor(() => {
      expect(list.mock.calls.length).toBeGreaterThan(before)
    })
  })

  it('shows the bot suspended with its reason, and no token, when the side service says it drifted (409 BOT_SUSPENDED)', async () => {
    const { port } = setup({ bots: [HERMES] })
    jest.spyOn(port, 'issueAgentToken').mockImplementation(() => {
      port.suspendBecause(HERMES.userId, 'backup_changed')
      return Promise.resolve({
        ok: false,
        error: 'suspended'
      } as never)
    })

    await giveToken()

    const row = await rowOf('Hermes')
    expect(await within(row).findByText('Suspended')).toBeTruthy()
    expect(
      within(row).getByText(
        'Its key backup changed without you: its agent was disconnected.'
      )
    ).toBeTruthy()
    expect(anyTokenDialog()).toBeNull()
    expect(screen.queryByText('Not done. Try again.')).toBeNull()
  })

  describe('« Copy » with a clipboard that does not work', () => {
    const copyToken = async (breakClipboard: () => void): Promise<void> => {
      setup({ bots: [HERMES] })
      await giveToken()
      const panel = await screen.findByRole('dialog', {
        name: tokenDialogName('Hermes')
      })
      breakClipboard()
      fireEvent.click(within(panel).getByRole('button', { name: 'Copy' }))
    }
    const noticeText = (): string =>
      [
        ...screen.queryAllByRole('alert', { hidden: true }),
        ...screen.queryAllByRole('status', { hidden: true })
      ]
        .map(node => node.textContent)
        .join(' ')

    it('says it could not copy when the browser refuses', async () => {
      await copyToken(() => {
        writeText.mockRejectedValue(new Error('denied'))
      })

      await waitFor(() => {
        expect(noticeText()).toMatch(/cop/i)
      })
      await flush()
      expect(unhandled).toEqual([])
    })

    it('keeps the notice of a refused copy on screen as an error, past the time of a plain toast', async () => {
      await copyToken(() => {
        writeText.mockRejectedValue(new Error('denied'))
      })
      await waitFor(() => {
        expect(noticeText()).toMatch(/cop/i)
      })

      await new Promise(resolve => setTimeout(resolve, 6000))

      expect(noticeText()).toMatch(/cop/i)
    }, 15_000)

    it('says it could not copy when there is no clipboard at all', async () => {
      await copyToken(() => {
        Object.assign(navigator, { clipboard: undefined })
      })

      await waitFor(() => {
        expect(noticeText()).toMatch(/cop/i)
      })
      await flush()
      expect(unhandled).toEqual([])
    })
  })
})
