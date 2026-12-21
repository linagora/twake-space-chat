interface Box {
  type: string
  start: number
  body: number
  end: number
}

type MoveOffset = (offset: number) => number | null

const HEADER_SIZE = 8
const LARGE_HEADER_SIZE = 16
const TABLE_HEADER_SIZE = 8
// Past it, a moved 32-bit chunk offset could wrap.
const MAX_FILE_SIZE = 0xffffffff

const TRACK_CONTAINERS = ['trak', 'mdia', 'minf', 'stbl']
// Each holds, or hides, file positions this module does not rewrite.
const UNMOVABLE_TOP_LEVEL = ['moof', 'meta']
const UNMOVABLE_IN_INDEX = ['mvex', 'cmov', 'saio']

const viewOf = (data: Uint8Array): DataView =>
  new DataView(data.buffer, data.byteOffset, data.byteLength)

function readBox(view: DataView, start: number, limit: number): Box | null {
  if (start + HEADER_SIZE > limit) return null
  const type = String.fromCharCode(
    ...[4, 5, 6, 7].map(at => view.getUint8(start + at))
  )
  const size = view.getUint32(start)
  const isLarge = size === 1
  if (isLarge && start + LARGE_HEADER_SIZE > limit) return null
  const headerSize = isLarge ? LARGE_HEADER_SIZE : HEADER_SIZE
  const end =
    start + (isLarge ? Number(view.getBigUint64(start + HEADER_SIZE)) : size)
  const body = start + headerSize
  return end < body || end > limit ? null : { type, start, body, end }
}

function readBoxes(view: DataView, start: number, end: number): Box[] | null {
  const boxes: Box[] = []
  for (let at = start; at < end;) {
    const box = readBox(view, at, end)
    if (!box) return null
    boxes.push(box)
    at = box.end
  }
  return boxes
}

function moveChunkOffsets(
  view: DataView,
  { type, body, end }: Box,
  move: MoveOffset
): boolean {
  const isLarge = type === 'co64'
  const entrySize = isLarge ? 8 : 4
  const first = body + TABLE_HEADER_SIZE
  if (first > end) return false
  const last = first + view.getUint32(body + 4) * entrySize
  if (last > end) return false
  for (let at = first; at < last; at += entrySize) {
    const offset = move(
      isLarge ? Number(view.getBigUint64(at)) : view.getUint32(at)
    )
    if (offset === null) return false
    if (isLarge) view.setBigUint64(at, BigInt(offset))
    else view.setUint32(at, offset)
  }
  return true
}

function moveIndexOffsets(
  view: DataView,
  { body, end }: Box,
  move: MoveOffset
): boolean {
  const boxes = readBoxes(view, body, end)
  if (!boxes) return false
  return boxes.every(box => {
    if (UNMOVABLE_IN_INDEX.includes(box.type)) return false
    if (box.type === 'stco' || box.type === 'co64') {
      return moveChunkOffsets(view, box, move)
    }
    return (
      !TRACK_CONTAINERS.includes(box.type) || moveIndexOffsets(view, box, move)
    )
  })
}

function findLateIndex(data: Uint8Array): { media: Box; index: Box } | null {
  if (data.length > MAX_FILE_SIZE) return null
  const boxes = readBoxes(viewOf(data), 0, data.length)
  if (!boxes || boxes.some(box => UNMOVABLE_TOP_LEVEL.includes(box.type))) {
    return null
  }
  const [index, ...others] = boxes.filter(box => box.type === 'moov')
  const media = boxes.find(box => box.type === 'mdat')
  if (!index || !media || others.length > 0) return null
  return index.start > media.start ? { media, index } : null
}

/**
 * An MP4 or QuickTime file whose index (`moov`) comes after its media only
 * plays once downloaded whole from a server without `Range`. In any doubt the
 * file is returned as is: a wrong offset would break it.
 */
export function moveVideoIndexFirst(data: Uint8Array): Uint8Array {
  const late = findLateIndex(data)
  if (!late) return data
  const { media, index } = late
  const size = index.end - index.start
  const moved = new Uint8Array(data.length)
  moved.set(data.subarray(0, media.start))
  moved.set(data.subarray(index.start, index.end), media.start)
  moved.set(data.subarray(media.start, index.start), media.start + size)
  moved.set(data.subarray(index.end), index.end)

  const move: MoveOffset = offset => {
    if (offset >= media.start && offset < index.start) return offset + size
    return offset >= index.end && offset < data.length ? offset : null
  }
  const movedIndex = {
    ...index,
    start: media.start,
    body: media.start + index.body - index.start,
    end: media.start + size
  }
  return moveIndexOffsets(viewOf(moved), movedIndex, move) ? moved : data
}
