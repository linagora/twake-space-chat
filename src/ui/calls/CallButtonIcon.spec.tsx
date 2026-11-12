/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { CallButton } from './CallEntry'

// The real icons here: the size the user sees is the point of this spec
jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined]
}))
jest.mock('./useCall', () => ({
  useFrameState: () => 'none',
  useCall: () => ({ peopleCount: 0, isJoined: false }),
  useIsInCall: () => false,
  joinChoice: () => null,
  describeCallError: () => ''
}))
jest.mock('../chatAppContext', () => ({
  useChatApp: () => ({ app: { callControls: null } })
}))
jest.mock('../useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))

// The search and « … » of the room header draw their icon at the default
// size of twake-icons, 16 px: the camera stands beside them
const HEADER_ICON_SIZE = '16'

test('the call button of the header draws its camera at the size of its neighbours', () => {
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <CallButton roomId="!room:localhost" isDirect={false} mayStart />
    </QueryClientProvider>
  )

  const icon = screen.getByTestId('start-call').querySelector('svg')
  expect(icon?.getAttribute('width')).toBe(HEADER_ICON_SIZE)
  expect(icon?.getAttribute('height')).toBe(HEADER_ICON_SIZE)
})
