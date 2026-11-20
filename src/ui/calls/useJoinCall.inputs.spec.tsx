/** @jest-environment jsdom */
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { useJoinCall } from './useJoinCall'

/*
 * Regression of 2026-11-16. A join whose inputs were refused is ok (the user
 * is in the call, listen-only: calls.joinInputs.spec.ts), so the use case says
 * nothing. `useJoinCall` is the one place the button, the ring and the voice
 * rooms go through: after an OK join it compares the choice with the self tile
 * of `controls.media.tiles()` (the one with `isLocal`): the microphone asked
 * and the tile `isMuted`, or the camera asked and no `hasVideo`, is a toast
 * (`call.error.media_failed`, the key of the translation shown through the
 * mock of `t`). No toast when the tile is live, when the choice asked
 * nothing, or when the join failed (its callers say that error themselves).
 * The join result is given back unchanged.
 */
const mockJoin = jest.fn()
let mockTiles: { isLocal: boolean; isMuted: boolean; hasVideo: boolean }[] = []

jest.mock('../chatAppContext', () => ({
  useChatApp: () => ({
    accountKey: 'a',
    app: {
      calls: {
        callControls: { join: mockJoin, media: { tiles: () => mockTiles } }
      }
    }
  })
}))
jest.mock('../useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const self = (isMuted: boolean, hasVideo: boolean): (typeof mockTiles)[0] => ({
  isLocal: true,
  isMuted,
  hasVideo
})
const peer = { isLocal: false, isMuted: true, hasVideo: false }

let last: unknown
function Probe({
  withMicrophone,
  withCamera
}: {
  withMicrophone: boolean
  withCamera: boolean
}): React.ReactElement {
  const join = useJoinCall()
  return (
    <button
      type="button"
      onClick={() => {
        last = join('!team', { withMicrophone, withCamera }, false, 'pointer')
      }}
    >
      go
    </button>
  )
}

async function press(choice: {
  withMicrophone: boolean
  withCamera: boolean
}): Promise<void> {
  renderWithTheme(withToasts(<Probe {...choice} />))
  fireEvent.click(screen.getByText('go'))
  await waitFor(() => {
    expect(mockJoin).toHaveBeenCalledTimes(1)
  })
  await last
}

const TOAST = 'call.error.media_failed'

beforeEach(() => {
  localStorage.clear()
  mockJoin.mockReset()
  mockJoin.mockResolvedValue({ ok: true })
  mockTiles = []
  last = undefined
})

describe('useJoinCall: an input the browser refused', () => {
  it('says so when the microphone was asked and the user joins muted', async () => {
    mockTiles = [peer, self(true, false)]

    await press({ withMicrophone: true, withCamera: false })

    expect(await screen.findByText(TOAST)).toBeTruthy()
    expect(await last).toEqual({ ok: true })
  })

  it('says so when the camera was asked and the user has no video', async () => {
    mockTiles = [self(false, false)]

    await press({ withMicrophone: true, withCamera: true })

    expect(await screen.findByText(TOAST)).toBeTruthy()
  })

  it('says nothing when the inputs asked are live', async () => {
    mockTiles = [self(false, true)]

    await press({ withMicrophone: true, withCamera: true })

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(screen.queryByText(TOAST)).toBeNull()
  })

  it.each([
    ['no tile at all', []],
    ['only the tile of someone else', [peer]]
  ])('says nothing when there is %s for the user', async (_name, tiles) => {
    mockTiles = tiles

    await press({ withMicrophone: true, withCamera: true })

    expect(await last).toEqual({ ok: true })
    expect(screen.queryByText(TOAST)).toBeNull()
  })

  it('says nothing when the choice asked for no input', async () => {
    mockTiles = [self(true, false)]

    await press({ withMicrophone: false, withCamera: false })

    expect(screen.queryByText(TOAST)).toBeNull()
  })

  it('says nothing when the join failed: its callers report that', async () => {
    mockJoin.mockResolvedValue({ ok: false, error: 'no_focus' })
    mockTiles = [self(true, false)]

    await press({ withMicrophone: true, withCamera: false })

    expect(await last).toEqual({ ok: false, error: 'no_focus' })
    expect(screen.queryByText(TOAST)).toBeNull()
  })
})
