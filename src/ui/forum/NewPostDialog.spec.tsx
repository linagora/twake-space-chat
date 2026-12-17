/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { InMemoryForum } from '@/test/fakes/InMemoryForum'
import { FORUM_ROOM, ME, renderForum } from '@/test/renderForum'

import { NewPostDialog } from './NewPostDialog'

/*
 * Need (D949, Clément 2026-12-17): in the « New post » dialog, typing in
 * Description moved the focus back to Title (and selected it). The field the
 * user types in keeps the focus, and what is typed stays there.
 */

jest.mock('../toasts', () => ({ showToast: jest.fn() }))
jest.mock('react-router', () => ({
  useNavigate: () => jest.fn(),
  useLocation: () => ({ pathname: '/', search: '', key: 'k' }),
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useParams: () => ({})
}))

function open(): void {
  renderForum(
    <NewPostDialog roomId={FORUM_ROOM} initialTitle="" onClose={jest.fn()} />,
    { forum: new InMemoryForum(ME, [FORUM_ROOM]) }
  )
}

describe('the « New post » dialog', () => {
  it('starts on the Title field', () => {
    open()

    expect(document.activeElement).toBe(
      screen.getByRole('textbox', { name: 'Title' })
    )
  })

  it('keeps the focus in Description while the user types in it', () => {
    open()
    const description = screen.getByRole('textbox', { name: 'Description' })

    description.focus()
    fireEvent.change(description, { target: { value: 'The app closes' } })
    fireEvent.change(description, { target: { value: 'The app closes on' } })

    expect((description as HTMLTextAreaElement).value).toBe('The app closes on')
    expect(document.activeElement).toBe(description)
  })

  it('keeps the focus in Description after the kind is chosen and the user goes on typing', () => {
    open()
    const description = screen.getByRole('textbox', { name: 'Description' })

    description.focus()
    fireEvent.click(screen.getByTestId('forum-form-kind-bug'))
    description.focus()
    fireEvent.change(description, { target: { value: 'After the kind' } })

    expect(document.activeElement).toBe(description)
  })
})
