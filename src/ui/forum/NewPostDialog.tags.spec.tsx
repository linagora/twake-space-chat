/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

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

function open(): InMemoryForum {
  const forum = new InMemoryForum(ME, [FORUM_ROOM])
  renderForum(
    <NewPostDialog roomId={FORUM_ROOM} initialTitle="" onClose={jest.fn()} />,
    { forum }
  )
  return forum
}

const tagsField = (): HTMLElement =>
  screen.getByRole('combobox', { name: 'Tags' })

function addTag(value: string): void {
  fireEvent.change(tagsField(), { target: { value } })
  fireEvent.keyDown(tagsField(), { key: 'Enter' })
}

const shown = (): string[] =>
  within(screen.getByTestId('forum-form'))
    .queryAllByTestId('forum-form-tag')
    .map(chip => chip.textContent)

async function submit(title: string): Promise<void> {
  fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), {
    target: { value: title }
  })
  await act(async () => {
    fireEvent.click(screen.getByTestId('forum-form-submit'))
    await new Promise(resolve => setTimeout(resolve, 0))
  })
}

describe('the « New post » dialog, with tags', () => {
  it('offers a free « Tags » field, which starts with no tag', () => {
    open()

    expect(tagsField()).toBeTruthy()
    expect(screen.getByTestId('forum-form-tags')).toBeTruthy()
    expect(shown()).toEqual([])
  })

  it('turns what is typed into a tag on Enter, and empties the field', () => {
    open()

    addTag('Android')

    expect(shown()).toEqual(['Android'])
    expect((tagsField() as HTMLInputElement).value).toBe('')
  })

  it('posts with the tags typed', async () => {
    const forum = open()
    addTag('Android')
    addTag('perf')

    await submit('Slow start')

    await waitFor(async () => {
      const [post] = await forum.fetchPosts(FORUM_ROOM)
      expect(post).toMatchObject({
        title: 'Slow start',
        tags: ['Android', 'perf']
      })
    })
  })

  it('posts with no tag when none is typed', async () => {
    const forum = open()

    await submit('No tag')

    await waitFor(async () => {
      const [post] = await forum.fetchPosts(FORUM_ROOM)
      expect(post).toMatchObject({ title: 'No tag', tags: [] })
    })
  })

  it('takes a tag back with Backspace on the empty field', async () => {
    const forum = open()
    addTag('Android')
    addTag('perf')

    fireEvent.keyDown(tagsField(), { key: 'Backspace' })
    expect(shown()).toEqual(['Android'])
    await submit('One tag left')

    await waitFor(async () => {
      const [post] = await forum.fetchPosts(FORUM_ROOM)
      expect(post?.tags).toEqual(['Android'])
    })
  })

  it('adds a tag once, whatever its case, and adds no empty tag', () => {
    open()

    addTag('Android')
    addTag('android')
    addTag('   ')

    expect(shown()).toEqual(['Android'])
  })

  it('adds no sixth tag', () => {
    open()

    for (const tag of ['a', 'b', 'c', 'd', 'e', 'f']) addTag(tag)

    expect(shown()).toEqual(['a', 'b', 'c', 'd', 'e'])
  })

  it('adds no tag of more than 30 characters', () => {
    open()

    addTag('x'.repeat(31))
    addTag('y'.repeat(30))

    expect(shown()).toEqual(['y'.repeat(30)])
  })
})
