/** @jest-environment jsdom */
import { render } from '@testing-library/react'
import { act } from 'react'

import { type MatrixCredentials } from '@/adapters/matrix/matrixLogin'
import { type LastRooms } from '@/domain/lastRooms'

import { type AppConfig } from './config'
import { keepLastRooms, readLastRooms } from './lastRooms'
import { SessionProvider, useSession } from './session'

const HS = 'https://hs.test'
const account = (name: string): MatrixCredentials => ({
  homeserverUrl: HS,
  userId: `@${name}:hs.test`,
  deviceId: `D${name}`,
  accessToken: `secret-${name}`
})
const A = account('a')
const B = account('b')
const LAST: LastRooms = {
  view: 'all',
  isFramed: false,
  sections: [{ rooms: [{ id: '!a', name: 'Alpha' }] }]
}

let mockStored: MatrixCredentials[] = []
const mockChecks = new Map<string, (isValid: boolean) => void>()

jest.mock('@/adapters/matrix/earlyAnswers', () => ({
  askEarly: () => undefined
}))
jest.mock('./sharedSession', () => ({ connectSharedSession: () => null }))
jest.mock('./navigatePage', () => ({
  assignPage: () => undefined,
  replacePage: () => undefined
}))
jest.mock('./twakeSso', () => ({
  completeTwakeSso: () => Promise.resolve(),
  signInTwakeSso: () => () => Promise.resolve(false),
  twakeSsoOf: () => null,
  platformOf: () => null,
  twakeSsoAsked: () => Promise.resolve()
}))
jest.mock('@/adapters/tom/discoverTwakeServices', () => ({
  // The start of the account never ends here
  discoverTwakeServices: () => new Promise(() => undefined)
}))
jest.mock('@/adapters/matrix/persistentSession', () => ({
  STORE_KEY_UNREADABLE: 'unreadable',
  indexedDbSessionVault: () => ({}),
  readPersistentSessions: () =>
    Promise.resolve({ accounts: mockStored, active: mockStored[0]?.userId }),
  forgetPersistentSession: () => Promise.resolve(),
  storePersistentSession: () => Promise.resolve(),
  saveActiveSession: () => Promise.resolve()
}))
jest.mock('@/adapters/matrix/sessionStore', () => ({
  isSessionValid: ({ userId }: MatrixCredentials) =>
    new Promise(resolve => {
      mockChecks.set(userId, resolve)
    }),
  readRetryAfterSeconds: () => null,
  signOutCredentials: () => Promise.resolve()
}))

let state: ReturnType<typeof useSession>['state']
function Probe(): null {
  state = useSession().state
  return null
}
const settle = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 200))
  })

// One boot per page: the two ends of the check are told in one test.
it('gives the last rooms before the server answers, and takes back those of a refused account', async () => {
  mockStored = [A, B]
  keepLastRooms(A.userId, LAST)
  keepLastRooms(B.userId, LAST)
  render(
    <SessionProvider config={{ homeserverUrl: HS } as AppConfig}>
      <Probe />
    </SessionProvider>
  )
  await settle()

  expect(state).toMatchObject({
    status: 'loading',
    lastRoomsOf: { userId: A.userId, homeserverUrl: HS }
  })
  expect(JSON.stringify(state)).not.toContain('secret')

  mockChecks.get(A.userId)?.(false)
  mockChecks.get(B.userId)?.(true)
  await settle()

  expect(state).toMatchObject({
    status: 'loading',
    lastRoomsOf: { userId: B.userId }
  })
  expect(readLastRooms(A.userId)).toBeNull()
  expect(readLastRooms(B.userId)).toEqual(LAST)
})
