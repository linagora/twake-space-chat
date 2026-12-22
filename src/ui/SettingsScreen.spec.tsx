/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react'

import { Folder, FolderOutlined, Icon } from '@linagora/twake-icons'

import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { SettingsScreen } from './SettingsScreen'

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useParams: () => ({}),
  Navigate: () => null
}))
jest.mock('@/app/session', () => ({
  useSession: () => ({ signOut: () => Promise.resolve() })
}))
jest.mock('./AppFrame', () => ({
  FramedShell: ({ start }: { start: unknown }) => start,
  useOwnProfile: () => ({ name: 'Ada', mxcUrl: undefined })
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const drawingOf = (icon: typeof Folder): string => {
  const { container, unmount } = render(<Icon icon={icon} />)
  const drawing = container.querySelector('svg')?.innerHTML ?? ''
  unmount()
  return drawing
}

describe('SettingsScreen', () => {
  it('draws the outlined folder before « Folders », like the other sections', () => {
    stubMediaBrowser()
    renderInChatApp(<SettingsScreen />, new InMemoryChatRepository({}))

    const outlined = drawingOf(FolderOutlined)
    expect(outlined).not.toBe(drawingOf(Folder))
    const folders = screen.getByRole('button', { name: 'folders.title' })
    expect(folders.querySelector('svg')?.innerHTML).toBe(outlined)
  })
})
