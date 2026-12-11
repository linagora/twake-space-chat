/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import type * as Mocks from '@/test/chatPaneMocks'
import {
  DESKTOP,
  PHONE,
  anInfo,
  atWidth,
  channel,
  opened,
  renderPane,
  setUpChatPaneSpec
} from '@/test/chatPaneSpec'

/*
 * The composer of a room on a phone (need of Clément, 2026-12-09, Figma
 * « mobile modern composer »): the conversation runs behind it. From 769 px up
 * it sits under the conversation as before.
 */

jest.mock(
  'react-router',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').routerMock
)
jest.mock(
  './useI18n',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').i18nMock
)

describe('ChatPane, the composer over the conversation', () => {
  setUpChatPaneSpec()

  it('floats over the conversation on a phone, with the new composer', async () => {
    atWidth(PHONE)
    renderPane({ room: channel(), info: anInfo() })

    await opened()
    const marked = screen
      .getByTestId('composer')
      .closest('[data-composer-floats]')
    expect(marked).not.toBeNull()
    expect(marked?.contains(screen.getByTestId('timeline'))).toBe(true)
  })

  it('floats over the conversation from 769 px up too, with the new composer (Swann, 2026-12-11)', async () => {
    atWidth(DESKTOP)
    renderPane({ room: channel(), info: anInfo() })

    await opened()
    const marked = screen
      .getByTestId('composer')
      .closest('[data-composer-floats]')
    expect(marked).not.toBeNull()
    expect(marked?.contains(screen.getByTestId('timeline'))).toBe(true)
  })
})
