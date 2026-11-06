/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { type ReactElement } from 'react'

import {
  type DriveLink,
  type DrivePick,
  type DrivePicker
} from '@/application/ports/DrivePicker'
import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { useDrivePicker } from './useDrivePicker'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
const mockTrack = jest.fn()
let mockPicker: DrivePicker | null = null
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: {
      drivePicker: mockPicker,
      tracking: {
        trackUiAction: (...args: unknown[]) => {
          mockTrack(...args)
        }
      }
    }
  })
}))

/** Drive signed in; what it answers comes when the test says so. */
function aDrive(): {
  picker: DrivePicker
  pick: jest.Mock
  stop: jest.Mock
  answer: (picked: DrivePick | null) => Promise<void>
} {
  let settle: (picked: DrivePick | null) => void = () => undefined
  const pick = jest.fn(
    () =>
      new Promise<DrivePick | null>(resolve => {
        settle = resolve
      })
  )
  const stop = jest.fn()
  return {
    picker: {
      isSignedIn: () => true,
      signIn: () => Promise.resolve(),
      pick,
      stop
    },
    pick,
    stop,
    answer: picked =>
      act(async () => {
        settle(picked)
        await Promise.resolve()
      })
  }
}

// The composer around the hook: its callbacks are new at each render, as
// those of the conversation are
function Conversation({
  onFiles,
  onLinks,
  draft
}: {
  onFiles: (files: readonly File[], shortcuts: number) => void
  onLinks: (links: readonly DriveLink[]) => void
  draft: string
}): ReactElement {
  const drive = useDrivePicker(
    '!room',
    (files, shortcuts) => {
      onFiles(files, shortcuts)
    },
    links => {
      onLinks(links)
    },
    true
  )
  return (
    <>
      <p>{draft}</p>
      <button type="button" onClick={drive.button?.onClick}>
        {drive.button?.label}
      </button>
      {drive.dialog}
    </>
  )
}

describe('useDrivePicker', () => {
  it('keeps one Drive open while the conversation draws again, and sends what was picked once', async () => {
    const drive = aDrive()
    mockPicker = drive.picker
    const received: jest.Mock<undefined, [readonly File[], number]>[] = []
    const conversation = (draft: string): ReactElement => {
      const onFiles = jest.fn<undefined, [readonly File[], number]>()
      received.push(onFiles)
      return (
        <Conversation onFiles={onFiles} onLinks={jest.fn()} draft={draft} />
      )
    }
    const { rerender } = renderWithTheme(conversation(''))
    fireEvent.click(screen.getByRole('button', { name: 'drive.open' }))
    await waitFor(() => {
      expect(drive.pick).toHaveBeenCalledTimes(1)
    })

    // Someone types, a message comes: the conversation draws again
    rerender(themed(conversation('h')))
    rerender(themed(conversation('hi')))
    expect(drive.pick).toHaveBeenCalledTimes(1)
    expect(drive.stop).not.toHaveBeenCalled()

    const file = new File(['x'], 'report.pdf')
    await drive.answer({ kind: 'files', files: [file], shortcuts: 0 })

    const calls = received.flatMap(onFiles => onFiles.mock.calls)
    expect(calls).toEqual([[[file], 0]])
    expect(mockTrack).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'drive_files_picked',
        roomId: '!room',
        count: 1,
        as: 'attachment'
      })
    )
    // The dialog closes, after its transition
    await waitFor(() => {
      expect(screen.queryByTestId('drive-dialog')).toBeNull()
    })
  })

  it('sends the links picked as links', async () => {
    const drive = aDrive()
    mockPicker = drive.picker
    const onLinks = jest.fn()
    renderWithTheme(
      <Conversation onFiles={jest.fn()} onLinks={onLinks} draft="" />
    )
    fireEvent.click(screen.getByRole('button', { name: 'drive.open' }))
    await waitFor(() => {
      expect(drive.pick).toHaveBeenCalledTimes(1)
    })

    const link = { name: 'Plan', url: 'https://drive/plan' }
    await drive.answer({ kind: 'links', links: [link] })

    expect(onLinks).toHaveBeenCalledWith([link])
  })

  it('stops Drive when its dialog closes, and drops what it answers after', async () => {
    const drive = aDrive()
    mockPicker = drive.picker
    const onFiles = jest.fn()
    renderWithTheme(
      <Conversation onFiles={onFiles} onLinks={jest.fn()} draft="" />
    )
    fireEvent.click(screen.getByRole('button', { name: 'drive.open' }))
    await waitFor(() => {
      expect(drive.pick).toHaveBeenCalledTimes(1)
    })

    fireEvent.click(screen.getByTestId('drive-close'))

    expect(drive.stop).toHaveBeenCalledTimes(1)
    await drive.answer({
      kind: 'files',
      files: [new File(['x'], 'late.pdf')],
      shortcuts: 0
    })
    expect(onFiles).not.toHaveBeenCalled()
  })

  it('stops Drive when the conversation goes away', async () => {
    const drive = aDrive()
    mockPicker = drive.picker
    const { unmount } = renderWithTheme(
      <Conversation onFiles={jest.fn()} onLinks={jest.fn()} draft="" />
    )
    fireEvent.click(screen.getByRole('button', { name: 'drive.open' }))
    await waitFor(() => {
      expect(drive.pick).toHaveBeenCalledTimes(1)
    })

    unmount()

    expect(drive.stop).toHaveBeenCalledTimes(1)
  })
})
