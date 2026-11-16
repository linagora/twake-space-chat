/** @jest-environment jsdom */
import { screen } from '@testing-library/react'
import { type ReactElement, type ReactNode } from 'react'

import { ALPHA, renderCreateRoom } from '@/test/renderCreateRoom'

import { CreateRoomScreen } from './CreateRoomScreen'

// The screen around the form: which form a path or a link asks for, and the
// frame it is in (the room list beside it, or alone in Twake Space)

jest.mock('./AppFrame', () => ({
  FramedShell: ({
    start,
    banner,
    main
  }: {
    start: ReactNode
    banner: ReactNode
    main: ReactNode
  }): ReactElement => (
    <div data-testid="framed">
      {start}
      {banner}
      {main}
    </div>
  )
}))
jest.mock('./RoomList', () => ({
  RoomList: (): ReactElement => <div data-testid="room-list" />
}))
jest.mock('./SecurityBanner', () => ({
  SecurityBanner: (): ReactElement => <div data-testid="security-banner" />
}))
jest.mock('@/ds/ChatShell/ChatShell', () => ({
  ChatShell: ({ main }: { main: ReactNode }): ReactElement => (
    <div data-testid="embed-shell">{main}</div>
  )
}))

let mockPathname = '/new/feed'
let mockParams: Record<string, string> = {}
jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useLocation: () => ({ pathname: mockPathname, key: 'default' }),
  useSearchParams: () => [new URLSearchParams()],
  useParams: () => mockParams
}))

const LABELS = { start: 'Rooms', main: 'New', end: 'Info' }

beforeEach(() => {
  mockPathname = '/new/feed'
  mockParams = {}
})

describe('the screen of a new conversation', () => {
  it.each([
    ['direct', 'New direct message'],
    ['feed', 'New feed'],
    ['space', 'New Space'],
    ['voice', 'New voice room'],
    ['page', 'New broadcast']
  ])('opens the form of « %s » the path asks for', (kind, title) => {
    mockParams = { kind }
    renderCreateRoom(<CreateRoomScreen labels={LABELS} />)
    expect(screen.getByRole('heading', { name: title })).toBeTruthy()
  })

  it('opens a new group with its people first when the path says none', () => {
    renderCreateRoom(<CreateRoomScreen labels={LABELS} />)
    expect(screen.getByRole('heading', { name: 'Add people' })).toBeTruthy()
  })

  it('opens a new group for a kind it does not know', () => {
    mockParams = { kind: 'bogus' }
    renderCreateRoom(<CreateRoomScreen labels={LABELS} />)
    expect(screen.getByRole('heading', { name: 'Add people' })).toBeTruthy()
  })

  it('opens the kind the room route gives when the path has none', () => {
    renderCreateRoom(<CreateRoomScreen labels={LABELS} kind="voice" />)
    expect(screen.getByRole('heading', { name: 'New voice room' })).toBeTruthy()
  })

  it('prefers the kind of the path to the one of the route', () => {
    mockParams = { kind: 'feed' }
    renderCreateRoom(<CreateRoomScreen labels={LABELS} kind="voice" />)
    expect(screen.getByRole('heading', { name: 'New feed' })).toBeTruthy()
  })

  it('makes a new group in the space it is given', () => {
    renderCreateRoom(<CreateRoomScreen labels={LABELS} parentId={ALPHA} />)
    expect(screen.getByRole('heading', { name: 'Create a group' })).toBeTruthy()
  })

  it('draws the room list and the security banner beside the form', () => {
    renderCreateRoom(<CreateRoomScreen labels={LABELS} />)
    expect(screen.getByTestId('framed')).toBeTruthy()
    expect(screen.getByTestId('room-list')).toBeTruthy()
    expect(screen.getByTestId('security-banner')).toBeTruthy()
    expect(screen.queryByTestId('embed-shell')).toBeNull()
  })

  it('draws the form alone inside Twake Space (under /embed)', () => {
    mockPathname = '/embed/new/feed'
    mockParams = { kind: 'feed' }
    renderCreateRoom(<CreateRoomScreen labels={LABELS} />)
    expect(screen.getByTestId('embed-shell')).toBeTruthy()
    expect(screen.queryByTestId('room-list')).toBeNull()
    expect(screen.queryByTestId('framed')).toBeNull()
    expect(screen.getByRole('heading', { name: 'New feed' })).toBeTruthy()
  })
})
