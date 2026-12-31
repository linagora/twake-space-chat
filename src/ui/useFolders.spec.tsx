/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { type ReactElement } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type Folder } from '@/domain/folders'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ChatAppProvider } from './chatAppContext'
import { foldersQuery, roomListQuery } from './queries'
import { ToastHost } from './toasts'
import { useFolders } from './useFolders'

let mockIsTeamsTab = true
jest.mock('@/app/teamsTab', () => ({ isTeamsTab: () => mockIsTeamsTab }))

const ROOM = '!plan:x'
const named = (...names: string[]): Folder[] =>
  names.map(name => ({ name, include: [], exclude: [] }))

function Probe(): ReactElement {
  const { folders, remove } = useFolders()
  const [folder] = folders.filter(({ name }) => name === 'Work')
  return (
    <button
      type="button"
      data-testid="remove"
      disabled={!folder}
      onClick={() => void (folder && remove(folder))}
    />
  )
}

async function removeWork(): Promise<{
  saved: () => Promise<string[]>
  isRoomIn: () => Promise<boolean>
  add: (name: string) => Promise<void>
}> {
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM })]
  })
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  await app.rooms.saveFolders(named('First', 'Work', 'Last'), 'pointer')
  await app.rooms.setRoomFolder(ROOM, 'Work', true, 'pointer')
  const client = new QueryClient()
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider client={client}>
        <ChatAppProvider value={{ app, accountKey: 'a', userId: '@me:x' }}>
          <Probe />
          <ToastHost />
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  await waitFor(() => {
    expect(client.getQueryData(roomListQuery(app, 'a').queryKey)).toBeTruthy()
    expect(screen.getByTestId<HTMLButtonElement>('remove').disabled).toBe(false)
  })
  await act(async () => {
    fireEvent.click(screen.getByTestId('remove'))
    await Promise.resolve()
  })
  const saved = async (): Promise<string[]> =>
    (await app.rooms.fetchFolders())
      .filter(folder => !folder.builtin)
      .map(folder => folder.name)
  await waitFor(async () => {
    expect(await saved()).toEqual(['First', 'Last'])
  })
  return {
    saved,
    isRoomIn: async () =>
      (await app.rooms.fetchRoomList()).some(entry =>
        entry.folders?.includes('Work')
      ),
    add: async name => {
      await app.rooms.saveFolders(named('First', 'Last', name), 'pointer')
      await act(() => client.refetchQueries(foldersQuery(app, 'a')))
    }
  }
}

describe('a folder deleted in a tab of Teams', () => {
  it('comes back where it was with its rooms, and keeps a folder made since', async () => {
    mockIsTeamsTab = true
    const { saved, isRoomIn, add } = await removeWork()
    expect(await isRoomIn()).toBe(false)
    expect(await screen.findByText('Folder deleted')).toBeTruthy()
    await add('New')

    fireEvent.click(screen.getByTestId('undo'))

    await waitFor(async () => {
      expect(await saved()).toEqual(['First', 'Work', 'Last', 'New'])
    })
    expect(await isRoomIn()).toBe(true)
  })

  it('has no Undo outside Teams', async () => {
    mockIsTeamsTab = false
    const { isRoomIn } = await removeWork()

    expect(await isRoomIn()).toBe(false)
    expect(screen.queryByTestId('undo')).toBe(null)
  })
})
