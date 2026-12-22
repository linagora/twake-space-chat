/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, screen } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { controlsWithoutOwnId, idsNamingPeople } from '@/test/controlIds'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'

import { SettingsScreen } from './SettingsScreen'
import { ChatAppProvider } from './chatAppContext'

let mockSection: string | undefined
jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useParams: () => ({ section: mockSection }),
  useLocation: () => ({ pathname: '/settings', search: '', key: 'k' }),
  Navigate: () => null
}))
let mockAccounts: unknown[] = []
jest.mock('@/app/session', () => ({
  useSession: () => ({
    signOut: () => Promise.resolve(),
    signOutAll: () => Promise.resolve(),
    switchAccount: () => undefined,
    state: {
      status: 'ready',
      accounts: mockAccounts,
      activeUserId: '@quillon:zorghs'
    }
  })
}))
jest.mock('./AppFrame', () => ({
  FramedShell: ({ start, main }: { start: unknown; main: unknown }) => (
    <>
      {start}
      {main}
    </>
  ),
  useOwnProfile: () => ({ name: 'quillonname', mxcUrl: undefined })
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ME = '@quillon:zorghs'
const OTHER = '@vexmira:zorghs'
const PRIVATE = ['quillon', 'quillonname', 'vexmira', 'zorghs', 'zorgfolder']

async function renderSection(section: string | undefined): Promise<void> {
  stubMediaBrowser()
  mockSection = section
  const repository = new InMemoryChatRepository({})
  repository.folderList = [{ name: 'zorgfolder', include: [], exclude: [] }]
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(ME),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  mockAccounts = [ME, OTHER].map(userId => ({
    userId,
    accountKey: userId,
    app
  }))
  renderWithTheme(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
        <SettingsScreen />
      </ChatAppProvider>
    </QueryClientProvider>
  )
  for (let tick = 0; tick < 5; tick += 1) {
    await act(() => new Promise(resolve => setTimeout(resolve, 0)))
  }
}

const SECTIONS = [
  'account',
  'accounts',
  'notifications',
  'appearance',
  'shortcuts',
  'folders',
  'archive',
  'security',
  'about'
]

describe('the controls of the Settings', () => {
  it.each(SECTIONS)(
    'every control of « %s » has its own static test id',
    async section => {
      await renderSection(section)

      expect(screen.getByTestId(`settings-${section}`)).toBeTruthy()
      expect(controlsWithoutOwnId(document.body)).toEqual([])
    }
  )

  it.each(SECTIONS)('no test id of « %s » names the user', async section => {
    await renderSection(section)

    expect(screen.getByTestId(`settings-${section}`)).toBeTruthy()
    expect(idsNamingPeople(document.body, PRIVATE)).toEqual([])
  })
})
