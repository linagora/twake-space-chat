/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { type Attachment } from '@/domain/attachment'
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
const PHOTO = new File(['x'], 'crash.png', { type: 'image/png' })

const picture: Attachment = {
  kind: 'image',
  name: 'screenshot.png',
  mimeType: 'image/png',
  size: 1000,
  isEncrypted: false,
  dimensions: { width: 320, height: 180 },
  duration: null
}

beforeEach(() => {
  Object.defineProperty(File.prototype, 'arrayBuffer', {
    configurable: true,
    value: () => Promise.resolve(new ArrayBuffer(1))
  })
  URL.createObjectURL = (blob: Blob) => `blob:${blob.type}`
  URL.revokeObjectURL = () => undefined
})

async function open(
  options: {
    image?: boolean
    replies?: { id: string; text: string; attachment?: Attachment }[]
  } = {}
): Promise<ReturnType<typeof renderForum>> {
  const forum = new InMemoryForum(ME, [FORUM_ROOM])
  const saved = await forum.savePost(FORUM_ROOM, {
    title: 'Crash on start',
    kind: 'bug',
    text: 'The app closes right after the logo',
    ...(options.image
      ? {
          image: {
            name: 'crash.png',
            mimeType: 'image/png',
            data: new Uint8Array([1])
          }
        }
      : {})
  })
  if (!saved.ok || saved.postId !== POST) throw new Error('seed failed')
  return renderForum(
    <ForumPostPane roomId={FORUM_ROOM} postId={POST} onClose={jest.fn()} />,
    {
      forum,
      roots: [{ id: POST, text: 'Crash on start\n\nThe app closes' }],
      replies: { [POST]: options.replies ?? [] }
    }
  )
}

const pick = (file: File): void => {
  fireEvent.change(screen.getByTestId('composer-file'), {
    target: { files: [file] }
  })
}

describe('images in the replies of a post', () => {
  it('sends a picked image into the thread of the post, as a reply', async () => {
    const { repository } = await open()
    await screen.findByRole('heading', { name: 'Crash on start' })

    pick(PHOTO)
    await screen.findByTestId('composer-attachment')
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    })

    await waitFor(() => {
      const sent = repository.sentAttachments.find(
        each => each.file.name === 'crash.png'
      )
      expect(sent?.roomId).toBe(FORUM_ROOM)
      expect(sent?.threadId).toBe(POST)
      expect(sent?.file.mimeType).toBe('image/png')
    })
  })

  it('sends the text typed with the image as its caption', async () => {
    const { repository } = await open()
    await screen.findByRole('heading', { name: 'Crash on start' })
    const field = screen.getByRole('textbox', { name: /reply/i })
    act(() => {
      field.focus()
    })
    field.textContent = 'Here is the crash'
    const node = field.firstChild ?? field
    document.getSelection()?.setBaseAndExtent(node, 17, node, 17)
    fireEvent.input(field)

    pick(PHOTO)
    await screen.findByTestId('composer-attachment')
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    })

    await waitFor(() => {
      const sent = repository.sentAttachments.find(
        each => each.file.caption === 'Here is the crash'
      )
      expect(sent?.threadId).toBe(POST)
    })
  })

  it('shows a reply that is an image, not only its text', async () => {
    await open({
      replies: [{ id: '$r1', text: 'See this', attachment: picture }]
    })

    expect(
      await screen.findByRole('button', { name: 'Open screenshot.png' })
    ).toBeTruthy()
    expect(screen.getByText('See this')).toBeTruthy()
  })

  it('shows an image reply that has no text', async () => {
    await open({ replies: [{ id: '$r1', text: '', attachment: picture }] })

    expect(
      await screen.findByRole('button', { name: 'Open screenshot.png' })
    ).toBeTruthy()
  })

  it('keeps a plain text reply as it was', async () => {
    await open({ replies: [{ id: '$r1', text: 'Same on my laptop' }] })

    expect(await screen.findByText('Same on my laptop')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Open / })).toBeNull()
  })

  it('shows the failure of an image that could not be sent, with a way to try again', async () => {
    const { app } = await open()
    jest
      .spyOn(app.attachments, 'sendAttachment')
      .mockResolvedValue({ ok: false, error: 'connection_failed' })
    await screen.findByRole('heading', { name: 'Crash on start' })

    pick(PHOTO)
    await screen.findByTestId('composer-attachment')
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    })

    expect(await screen.findByRole('button', { name: 'Retry' })).toBeTruthy()
  })
})

const report: Attachment = {
  kind: 'file',
  name: 'report.pdf',
  mimeType: 'application/pdf',
  size: 2048,
  isEncrypted: false,
  dimensions: null,
  duration: null
}

describe('the file of a reply', () => {
  it('shows a file that is not an image as a chip that downloads it, with its name', async () => {
    await open({ replies: [{ id: '$r1', text: '', attachment: report }] })

    expect(
      await screen.findByRole('button', { name: /report\.pdf/ })
    ).toBeTruthy()
    expect(
      screen.getByRole('button', { description: 'Download report.pdf' })
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Open report.pdf' })).toBeNull()
  })

  it('opens the viewer on the image of a reply when « Open » is pressed', async () => {
    await open({
      replies: [{ id: '$r1', text: 'See this', attachment: picture }]
    })

    fireEvent.click(
      await screen.findByRole('button', { name: 'Open screenshot.png' })
    )

    expect(await screen.findByTestId('image-viewer')).toBeTruthy()
  })
})

describe('the image of a post', () => {
  it('shows the image of the post in its card', async () => {
    await open({ image: true })

    expect(
      await screen.findByRole('button', { name: 'Open crash.png' })
    ).toBeTruthy()
    expect(screen.getByText('The app closes right after the logo')).toBeTruthy()
  })

  it('shows no image in the card of a post without one', async () => {
    await open()

    await screen.findByRole('heading', { name: 'Crash on start' })
    expect(screen.queryByRole('button', { name: /^Open / })).toBeNull()
  })
})
