import { stagedTile } from './stagedTile'

const file = (name: string, type: string): File =>
  new File(['x'], name, { type })

describe('stagedTile, how a waiting file shows above the field', () => {
  it('shows an image by its local preview', () => {
    expect(stagedTile(file('photo.png', 'image/png'), 'blob:p', 'a')).toEqual({
      id: 'a',
      name: 'photo.png',
      kind: 'image',
      src: 'blob:p'
    })
  })

  it('shows an SVG as an image (in an <img>, where no script runs)', () => {
    expect(
      stagedTile(file('logo.svg', 'image/svg+xml'), 'blob:s', 'b').kind
    ).toBe('image')
  })

  it('shows a video by its local preview', () => {
    expect(stagedTile(file('clip.mp4', 'video/mp4'), 'blob:v', 'c')).toEqual({
      id: 'c',
      name: 'clip.mp4',
      kind: 'video',
      src: 'blob:v'
    })
  })

  it('knows a video by its extension when the browser gave no type (.mov)', () => {
    expect(stagedTile(file('movie.mov', ''), 'blob:m', 'd').kind).toBe('video')
  })

  it('shows a PDF as a file, with no source', () => {
    expect(stagedTile(file('doc.pdf', 'application/pdf'), null, 'e')).toEqual({
      id: 'e',
      name: 'doc.pdf',
      kind: 'file',
      src: null
    })
  })

  it('shows an image with no preview as a file', () => {
    expect(stagedTile(file('photo.png', 'image/png'), null, 'f')).toEqual({
      id: 'f',
      name: 'photo.png',
      kind: 'file',
      src: null
    })
  })

  it('shows a video with no preview as a file', () => {
    expect(stagedTile(file('clip.mp4', 'video/mp4'), null, 'g').kind).toBe(
      'file'
    )
  })

  it('shows a file that has a preview but is neither image nor video as a file', () => {
    expect(stagedTile(file('note.txt', 'text/plain'), 'blob:n', 'h').kind).toBe(
      'file'
    )
  })
})
