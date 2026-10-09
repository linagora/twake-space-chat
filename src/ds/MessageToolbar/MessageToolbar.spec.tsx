/** @jest-environment jsdom */
import { screen, waitFor } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { MessageToolbarMenu } from './MessageToolbar'

describe('MessageToolbarMenu', () => {
  it('puts the keyboard on its first item when it has no toolbar', async () => {
    const anchor = document.createElement('button')
    document.body.append(anchor)
    renderWithTheme(
      <MessageToolbarMenu
        anchor={anchor}
        placement="below"
        onClose={jest.fn()}
        items={[
          { label: 'Mark as unread', icon: null, onClick: jest.fn() },
          { label: 'Leave', icon: null, onClick: jest.fn() }
        ]}
      />
    )

    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByRole('menuitem', { name: 'Mark as unread' })
      )
    })
  })
})
