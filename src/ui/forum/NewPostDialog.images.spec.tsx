/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryForum } from '@/test/fakes/InMemoryForum'
import { FORUM_ROOM, ME, renderForum } from '@/test/renderForum'

import { NewPostDialog } from './NewPostDialog'

jest.mock('../toasts', () => ({ showToast: jest.fn() }))
jest.mock('react-router', () => ({
  useNavigate: () => jest.fn(),
  useLocation: () => ({ pathname: '/', search: '', key: 'k' }),
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useParams: () => ({})
}))

const PHOTO = new File(['x'], 'crash.png', { type: 'image/png' })
const NOTE = new File(['x'], 'note.txt', { type: 'text/plain' })

beforeEach(() => {
  Object.defineProperty(File.prototype, 'arrayBuffer', {
    configurable: true,
    value: () => Promise.resolve(new ArrayBuffer(1))
  })
  URL.createObjectURL = () => 'blob:preview'
  URL.revokeObjectURL = () => undefined
})

function open(): InMemoryForum {
  const forum = new InMemoryForum(ME, [FORUM_ROOM])
  renderForum(
    <NewPostDialog roomId={FORUM_ROOM} initialTitle="" onClose={jest.fn()} />,
    { forum }
  )
  return forum
}

const fileInput = (): HTMLInputElement => {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')
  if (!input) throw new Error('no file input')
  return input
}

const pick = (file: File): void => {
  fireEvent.change(fileInput(), { target: { files: [file] } })
}

async function submit(title: string): Promise<void> {
  fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), {
    target: { value: title }
  })
  await act(async () => {
    fireEvent.click(screen.getByTestId('forum-form-submit'))
    await new Promise(resolve => setTimeout(resolve, 0))
  })
}

describe('the « New post » dialog, with an image', () => {
  it('offers an « Add image » button, for one image only', () => {
    open()

    expect(screen.getByRole('button', { name: 'Add image' })).toBeTruthy()
    expect(fileInput().accept).toBe('image/*')
    expect(fileInput().multiple).toBe(false)
  })

  it('shows the name of the picked image, and a way to remove it', async () => {
    open()

    pick(PHOTO)

    expect(await screen.findByText('crash.png')).toBeTruthy()
    expect(screen.getByRole('button', { name: /remove image/i })).toBeTruthy()
  })

  it('posts with the image picked', async () => {
    const forum = open()
    pick(PHOTO)
    await screen.findByText('crash.png')

    await submit('Crash with a picture')

    await waitFor(async () => {
      const [post] = await forum.fetchPosts(FORUM_ROOM)
      expect(post?.title).toBe('Crash with a picture')
      expect(post?.image).toMatchObject({
        kind: 'image',
        name: 'crash.png',
        mimeType: 'image/png'
      })
    })
  })

  it('posts without the image once it is removed', async () => {
    const forum = open()
    pick(PHOTO)
    await screen.findByText('crash.png')

    fireEvent.click(screen.getByRole('button', { name: /remove image/i }))
    await submit('No picture after all')

    expect(screen.queryByText('crash.png')).toBeNull()
    await waitFor(async () => {
      const [post] = await forum.fetchPosts(FORUM_ROOM)
      expect(post?.title).toBe('No picture after all')
      expect(post?.image).toBeNull()
    })
  })

  it('refuses a file that is not an image', async () => {
    const forum = open()

    pick(NOTE)
    await submit('A note')

    expect(screen.queryByText('note.txt')).toBeNull()
    await waitFor(async () => {
      const [post] = await forum.fetchPosts(FORUM_ROOM)
      expect(post?.image).toBeNull()
    })
  })

  it('posts as before when no image is picked', async () => {
    const forum = open()

    await submit('Text only')

    await waitFor(async () => {
      const [post] = await forum.fetchPosts(FORUM_ROOM)
      expect(post).toMatchObject({ title: 'Text only', image: null })
    })
  })
})
