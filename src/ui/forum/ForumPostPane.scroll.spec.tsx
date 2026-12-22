/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { aMessage } from '@/test/builders'
import { InMemoryForum } from '@/test/fakes/InMemoryForum'
import { FORUM_ROOM, ME, renderForum } from '@/test/renderForum'

import { ForumPostPane } from './ForumPostPane'

jest.mock('../toasts', () => ({ showToast: jest.fn() }))
jest.mock('react-router', () => ({
  useNavigate: () => jest.fn(),
  useLocation: () => ({ pathname: '/rooms/!forum:test', search: '', key: 'k' }),
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useParams: () => ({})
}))

const POST = '$post1'
let scrolled: Element[]

beforeEach(() => {
  scrolled = []
})

async function open(): Promise<ReturnType<typeof renderForum>> {
  const forum = new InMemoryForum(ME, [FORUM_ROOM])
  await forum.savePost(FORUM_ROOM, {
    title: 'Crash on start',
    kind: 'bug',
    text: 'The app closes'
  })
  const rendered = renderForum(
    <ForumPostPane roomId={FORUM_ROOM} postId={POST} onClose={jest.fn()} />,
    {
      forum,
      roots: [{ id: POST, text: 'Crash on start\n\nThe app closes' }],
      replies: { [POST]: [{ id: '$r1', text: 'Same on my laptop' }] }
    }
  )
  await screen.findByText('Same on my laptop')
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this)
  }
  return rendered
}

function typeAndSend(value: string): void {
  const field = screen.getByRole('textbox', { name: /reply/i })
  act(() => {
    field.focus()
  })
  field.textContent = value
  const node = field.firstChild ?? field
  document
    .getSelection()
    ?.setBaseAndExtent(node, value.length, node, value.length)
  fireEvent.input(field)
  act(() => {
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  })
}

describe('the replies of an open post, after the user sends one', () => {
  it('brings the new reply of the user into view, under the others', async () => {
    await open()

    typeAndSend('Thanks, I will try')

    const mine = await screen.findByText('Thanks, I will try')
    await waitFor(() => {
      expect(scrolled.some(each => each.contains(mine))).toBe(true)
    })
  })

  it('does not scroll to a reply that another member sends', async () => {
    const { repository } = await open()
    repository.seedThread(POST, [
      aMessage({ id: POST, text: 'Crash on start\n\nThe app closes' }),
      aMessage({ id: '$r1', text: 'Same on my laptop' }),
      aMessage({
        id: '$r2',
        text: 'Also on mine',
        senderId: '@peer:test',
        senderName: 'Peer'
      })
    ])

    act(() => {
      window.dispatchEvent(new Event('visibilitychange'))
    })

    await screen.findByText('Also on mine')
    expect(scrolled).toEqual([])
  })
})
