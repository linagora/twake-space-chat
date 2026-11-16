/** @jest-environment jsdom */
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { renderInChatApp } from '@/test/renderInChatApp'
import { withToasts } from '@/test/withToasts'

import { AddMembersDialog } from './AddMembersDialog'

// Issue #1204 (QA, 2026-11-13): adding someone the server refuses showed no
// error. The user is told why, in a toast (an error of an action is a toast,
// never an alert in the dialog), and can try again.

const BOB = '@bob:other.example'

function show(code: string): { onClose: jest.Mock } {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined
  })) as never
  const management = new InMemoryRoomManagement()
  management.saveMemberInvite = () =>
    Promise.resolve({ ok: false, error: code as never })
  const onClose = jest.fn()
  renderInChatApp(
    <I18nProvider lang="en">
      {withToasts(
        <AddMembersDialog
          roomId="!r:localhost"
          memberIds={new Set()}
          onClose={onClose}
          onInvited={() => undefined}
        />
      )}
    </I18nProvider>,
    new InMemoryChatRepository({ rooms: [], messages: {} }),
    management
  )
  return { onClose }
}

async function inviteBob(): Promise<void> {
  fireEvent.change(await screen.findByTestId('add-member-search'), {
    target: { value: BOB }
  })
  fireEvent.click(await screen.findByTestId('add-member-option'))
  fireEvent.click(screen.getByTestId('add-members-submit'))
}

describe('adding someone the server refuses', () => {
  it.each([
    [
      'federation_restricted',
      'Unable to invite this user. Communication between your servers is restricted.'
    ],
    [
      'invite_rejected',
      'Unable to add this user. The server rejected the invitation'
    ]
  ])(
    'says « %s » in a toast, with the sentence of the need',
    async (code, message) => {
      show(code)
      await inviteBob()
      expect(await screen.findByText(message, { exact: false })).toBeTruthy()
    }
  )

  it('never says it in an alert inside the dialog', async () => {
    show('federation_restricted')
    await inviteBob()
    await screen.findByText(/Communication between your servers is restricted/)
    expect(
      screen.getByTestId('add-members-dialog').querySelector('[role="alert"]')
    ).toBeNull()
  })

  it('keeps the dialog open with the person still checked, to try again', async () => {
    const { onClose } = show('invite_rejected')
    await inviteBob()
    await screen.findByText(/The server rejected the invitation/)
    await waitFor(() => {
      expect(
        screen.getByTestId<HTMLButtonElement>('add-members-submit').disabled
      ).toBe(false)
    })
    expect(onClose).not.toHaveBeenCalled()
  })
})
