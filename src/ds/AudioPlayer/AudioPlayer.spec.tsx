/** @jest-environment jsdom */
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { AudioPlayer } from './AudioPlayer'

function playFailsWith(name: string): void {
  jest.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (
    this: HTMLMediaElement
  ) {
    this.dispatchEvent(new Event('play'))
    return Promise.reject(new DOMException('cannot play', name))
  })
}

function renderPlayer(onPlayFailed: () => void): void {
  renderWithTheme(
    <AudioPlayer
      src="blob:sound"
      duration={10_000}
      playLabel="Play"
      pauseLabel="Pause"
      positionLabel="Position"
      speedLabel="Speed"
      downloadLabel="Download"
      formatTime={milliseconds => String(milliseconds)}
      onDownload={() => undefined}
      onPlayFailed={onPlayFailed}
    />
  )
}

describe('AudioPlayer', () => {
  beforeEach(() => {
    jest
      .spyOn(HTMLMediaElement.prototype, 'pause')
      .mockImplementation(() => undefined)
  })
  afterEach(() => {
    cleanup()
    jest.restoreAllMocks()
  })

  it('goes back to « Play » and says so when the browser cannot play the sound', async () => {
    playFailsWith('NotSupportedError')
    const onPlayFailed = jest.fn()
    renderPlayer(onPlayFailed)

    fireEvent.click(screen.getByRole('button', { name: 'Play' }))

    await waitFor(() => {
      expect(onPlayFailed).toHaveBeenCalledTimes(1)
    })
    expect(screen.getByRole('button', { name: 'Play' })).not.toBeNull()
  })

  it('says nothing when the play was interrupted by a pause', async () => {
    playFailsWith('AbortError')
    const onPlayFailed = jest.fn()
    renderPlayer(onPlayFailed)

    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(onPlayFailed).not.toHaveBeenCalled()
  })
})
