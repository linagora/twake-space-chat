import { moveVideoIndexFirst } from './videoIndex'

type Part = Uint8Array

const text = (s: string): Part => Uint8Array.from(s, c => c.charCodeAt(0))
const u32 = (n: number): Part => {
  const b = new Uint8Array(4)
  new DataView(b.buffer).setUint32(0, n)
  return b
}
const u64 = (n: number): Part => {
  const b = new Uint8Array(8)
  new DataView(b.buffer).setBigUint64(0, BigInt(n))
  return b
}
const cat = (...parts: Part[]): Part => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}
const box = (type: string, ...payload: Part[]): Part => {
  const body = cat(...payload)
  return cat(u32(8 + body.length), text(type), body)
}
const bigBox = (type: string, ...payload: Part[]): Part => {
  const body = cat(...payload)
  return cat(u32(1), text(type), u64(16 + body.length), body)
}
const toEnd = (type: string, ...payload: Part[]): Part =>
  cat(u32(0), text(type), ...payload)
const ftyp = (): Part => box('ftyp', text('qt  '), u32(0), text('qt  '))
const stco = (...offsets: number[]): Part =>
  box('stco', u32(0), u32(offsets.length), ...offsets.map(u32))
const co64 = (...offsets: number[]): Part =>
  box('co64', u32(0), u32(offsets.length), ...offsets.map(u64))
const track = (table: Part): Part =>
  box('trak', box('mdia', box('minf', box('stbl', table))))
const moov = (...tables: Part[]): Part =>
  box('moov', box('mvhd', new Uint8Array(20)), ...tables.map(track))

const SAMPLES = [text('AAAA'), text('BBBBBB'), text('CC')]
const mdatPayload = (): Part => cat(...SAMPLES)

const indexOf = (data: Part, type: string, from = 0): number => {
  const needle = text(type)
  for (let i = from + 4; i + 4 <= data.length; i += 1) {
    if (needle.every((c, k) => data[i + k] === c)) return i - 4
  }
  return -1
}

const readOffsets = (data: Part, type: 'stco' | 'co64', nth = 0): number[] => {
  let at = indexOf(data, type)
  for (let n = 0; n < nth; n += 1) at = indexOf(data, type, at + 1)
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const count = view.getUint32(at + 12)
  return Array.from({ length: count }, (_, i) =>
    type === 'stco'
      ? view.getUint32(at + 16 + i * 4)
      : Number(view.getBigUint64(at + 16 + i * 8))
  )
}

const sampleAt = (data: Part, offset: number, length: number): string =>
  String.fromCharCode(...data.subarray(offset, offset + length))

const build = (
  before: Part[],
  tableFor: (mdatStart: number) => Part[],
  mdat: (p: Part) => Part = p => box('mdat', p),
  after: Part[] = []
): { file: Part; mdatStart: number } => {
  const head = cat(...before)
  const mdatStart = head.length + mdat(new Uint8Array(0)).length
  const file = cat(
    head,
    mdat(mdatPayload()),
    moov(...tableFor(mdatStart)),
    ...after
  )
  return { file, mdatStart }
}

const lastIndexFile = (): { file: Part; mdatStart: number } =>
  build([ftyp()], at => [stco(at, at + 4, at + 10)])

const expectSamplesIntact = (out: Part, offsets: number[]): void => {
  expect(sampleAt(out, offsets[0] ?? 0, 4)).toBe('AAAA')
  expect(sampleAt(out, offsets[1] ?? 0, 6)).toBe('BBBBBB')
  expect(sampleAt(out, offsets[2] ?? 0, 2)).toBe('CC')
}

describe('moveVideoIndexFirst, index moved', () => {
  it('puts moov before mdat, keeps the length, ftyp first and the media bytes', () => {
    const { file } = lastIndexFile()

    const out = moveVideoIndexFirst(file)

    expect(out).not.toBe(file)
    expect(out.length).toBe(file.length)
    expect(indexOf(out, 'ftyp')).toBe(0)
    expect(indexOf(out, 'moov')).toBeLessThan(indexOf(out, 'mdat'))
    expect(indexOf(out, 'moov')).toBeGreaterThan(0)
    const at = indexOf(out, 'mdat') + 8
    expect(Array.from(out.subarray(at, at + 12))).toEqual(
      Array.from(mdatPayload())
    )
  })

  it('keeps every stco offset on the same sample bytes', () => {
    const out = moveVideoIndexFirst(lastIndexFile().file)

    const [a, b, c] = readOffsets(out, 'stco')
    expect(sampleAt(out, a ?? 0, 4)).toBe('AAAA')
    expect(sampleAt(out, b ?? 0, 6)).toBe('BBBBBB')
    expect(sampleAt(out, c ?? 0, 2)).toBe('CC')
  })

  it('keeps every co64 offset on the same sample bytes', () => {
    const { file } = build([ftyp()], at => [co64(at, at + 4, at + 10)])

    const out = moveVideoIndexFirst(file)

    expect(out).not.toBe(file)
    expectSamplesIntact(out, readOffsets(out, 'co64'))
  })

  it('fixes the offsets of several tracks', () => {
    const { file } = build([ftyp()], at => [stco(at, at + 10), stco(at + 4)])

    const out = moveVideoIndexFirst(file)

    const [first, second] = [
      readOffsets(out, 'stco'),
      readOffsets(out, 'stco', 1)
    ]
    expect(sampleAt(out, first[0] ?? 0, 4)).toBe('AAAA')
    expect(sampleAt(out, first[1] ?? 0, 2)).toBe('CC')
    expect(sampleAt(out, second[0] ?? 0, 6)).toBe('BBBBBB')
  })

  it('keeps wide, free and a box after moov, and the offsets stay right', () => {
    const { file } = build(
      [ftyp(), box('wide'), box('free', new Uint8Array(5))],
      at => [stco(at, at + 4, at + 10)],
      p => box('mdat', p),
      [box('free', text('tail')), box('udta', text('xyz'))]
    )

    const out = moveVideoIndexFirst(file)

    expect(out.length).toBe(file.length)
    for (const type of ['wide', 'free', 'udta'])
      expect(indexOf(out, type)).toBeGreaterThan(-1)
    expect(indexOf(out, 'moov')).toBeLessThan(indexOf(out, 'mdat'))
    expect(indexOf(out, 'udta')).toBeGreaterThan(indexOf(out, 'mdat'))
    expectSamplesIntact(out, readOffsets(out, 'stco'))
  })

  it('fixes offsets into an mdat located after the old moov', () => {
    const early = box('mdat', text('XXXXXXXX'))
    const second = box('mdat', mdatPayload())
    const index = (at: number): Part => moov(stco(at, at + 4, at + 10))
    const headLength = ftyp().length + early.length + index(0).length + 8
    const file = cat(ftyp(), early, index(headLength), second)

    const out = moveVideoIndexFirst(file)

    expect(out).not.toBe(file)
    expectSamplesIntact(out, readOffsets(out, 'stco'))
  })

  it('works with an mdat of 64-bit size', () => {
    const { file } = build(
      [ftyp()],
      at => [stco(at, at + 4, at + 10)],
      p => bigBox('mdat', p)
    )

    const out = moveVideoIndexFirst(file)

    expect(out).not.toBe(file)
    expect(out.length).toBe(file.length)
    expectSamplesIntact(out, readOffsets(out, 'stco'))
  })

  it('does not change the array it is given', () => {
    const { file } = lastIndexFile()
    const before = Array.from(file)

    moveVideoIndexFirst(file)

    expect(Array.from(file)).toEqual(before)
  })

  it('works on a view of a larger buffer', () => {
    const { file } = lastIndexFile()
    const big = new Uint8Array(file.length + 30)
    big.fill(7)
    big.set(file, 13)
    const view = big.subarray(13, 13 + file.length)

    const out = moveVideoIndexFirst(view)

    expect(out.length).toBe(file.length)
    expect(indexOf(out, 'moov')).toBeLessThan(indexOf(out, 'mdat'))
    expectSamplesIntact(out, readOffsets(out, 'stco'))
  })
})

describe('moveVideoIndexFirst, returned as is', () => {
  it('when moov is already first', () => {
    const data = cat(ftyp(), moov(stco(1)), box('mdat', mdatPayload()))
    expect(moveVideoIndexFirst(data)).toBe(data)
  })

  it.each([
    ['Ogg', cat(text('OggS'), new Uint8Array(40))],
    ['WebM', Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4, 5, 6, 7, 8])],
    ['empty', new Uint8Array(0)],
    ['a few bytes', Uint8Array.from([0, 0, 0])]
  ])('for %s, which is no ISO container', (_name, data) => {
    expect(moveVideoIndexFirst(data)).toBe(data)
  })

  it('when moov has size 0 (runs to the end of the file)', () => {
    const head = ftyp()
    const at = head.length + 8
    const file = cat(
      head,
      box('mdat', mdatPayload()),
      toEnd(
        'moov',
        box('mvhd', new Uint8Array(20)),
        track(stco(at, at + 4, at + 10))
      )
    )
    expect(moveVideoIndexFirst(file)).toBe(file)
  })

  it('when a box size runs past the end of the file', () => {
    const { file } = lastIndexFile()
    const data = cat(file.subarray(0, file.length - 5))
    expect(moveVideoIndexFirst(data)).toBe(data)
  })

  it('when a box size is below 8', () => {
    const { file } = lastIndexFile()
    const data = cat(file, u32(4), text('free'))
    expect(moveVideoIndexFirst(data)).toBe(data)
  })

  it('for a fragmented file with a top-level moof', () => {
    const { file } = lastIndexFile()
    const data = cat(file, box('moof', new Uint8Array(8)))
    expect(moveVideoIndexFirst(data)).toBe(data)
  })

  it('for a moov with mvex', () => {
    const fragmented = cat(
      ftyp(),
      box('mdat', mdatPayload()),
      box('moov', box('mvex', new Uint8Array(4)), track(stco(20)))
    )
    expect(moveVideoIndexFirst(fragmented)).toBe(fragmented)
  })

  it('for a compressed moov (cmov)', () => {
    const data = cat(
      ftyp(),
      box('mdat', mdatPayload()),
      box('moov', box('cmov', new Uint8Array(8)))
    )
    expect(moveVideoIndexFirst(data)).toBe(data)
  })

  it('for two moov', () => {
    const { file } = lastIndexFile()
    const data = cat(file, moov(stco(1)))
    expect(moveVideoIndexFirst(data)).toBe(data)
  })

  it('without mdat', () => {
    const data = cat(ftyp(), box('free', new Uint8Array(4)), moov(stco(1)))
    expect(moveVideoIndexFirst(data)).toBe(data)
  })

  it('with a top-level meta', () => {
    const { file } = lastIndexFile()
    const data = cat(file, box('meta', new Uint8Array(8)))
    expect(moveVideoIndexFirst(data)).toBe(data)
  })

  it('with a saio in a stbl', () => {
    const { file } = build([ftyp()], at => [
      cat(stco(at, at + 4, at + 10), box('saio', new Uint8Array(12)))
    ])
    expect(moveVideoIndexFirst(file)).toBe(file)
  })

  it('when a chunk count is larger than its box', () => {
    const { file } = lastIndexFile()
    const bad = file.slice()
    const at = indexOf(bad, 'stco')
    new DataView(bad.buffer).setUint32(at + 12, 1000)
    expect(moveVideoIndexFirst(bad)).toBe(bad)
  })

  it('when a chunk offset is outside the file', () => {
    const { file } = build([ftyp()], at => [stco(at, at + 100_000)])
    expect(moveVideoIndexFirst(file)).toBe(file)
  })

  it('when a chunk offset is inside the old moov', () => {
    const { file } = build([ftyp()], at => [stco(at, at + 14)])
    expect(moveVideoIndexFirst(file)).toBe(file)
  })

  it('when a co64 offset is outside the file', () => {
    const { file } = build([ftyp()], at => [co64(at, 2 ** 40)])
    expect(moveVideoIndexFirst(file)).toBe(file)
  })
})

describe('moveVideoIndexFirst, offsets at the edges of the old index', () => {
  const tail = box('free', text('tail'))
  const TAIL = [tail]
  const oldMoovEnd = (at: number): number =>
    at + mdatPayload().length + moov(stco(0, 0)).length

  it('keeps a chunk offset on the first byte after the old moov', () => {
    let wanted = 0
    const { file } = build(
      [ftyp()],
      at => {
        wanted = oldMoovEnd(at)
        return [stco(at, wanted)]
      },
      p => box('mdat', p),
      TAIL
    )

    const out = moveVideoIndexFirst(file)

    expect(out).not.toBe(file)
    expect(readOffsets(out, 'stco')[1]).toBe(wanted)
  })

  it('accepts a box of 8 bytes, with nothing in it, as the last box', () => {
    const { file } = build(
      [ftyp()],
      at => [stco(at, at + 4)],
      p => box('mdat', p),
      [box('free')]
    )

    const out = moveVideoIndexFirst(file)

    expect(out).not.toBe(file)
    expect(out.length).toBe(file.length)
    const [first, second] = readOffsets(out, 'stco')
    expect(sampleAt(out, first ?? 0, 4)).toBe('AAAA')
    expect(sampleAt(out, second ?? 0, 6)).toBe('BBBBBB')
  })

  it('accepts a chunk table with no entry', () => {
    const { file } = build([ftyp()], () => [stco()])

    const out = moveVideoIndexFirst(file)

    expect(out).not.toBe(file)
    expect(indexOf(out, 'moov')).toBeLessThan(indexOf(out, 'mdat'))
  })

  it('returns the file as is for an offset on the first byte of the old moov', () => {
    const { file } = build([ftyp()], at => [
      stco(at, at + mdatPayload().length)
    ])
    expect(moveVideoIndexFirst(file)).toBe(file)
  })

  it('returns the file as is for an offset on the length of the file', () => {
    const { file } = build(
      [ftyp()],
      at => [stco(at, oldMoovEnd(at) + tail.length)],
      p => box('mdat', p),
      TAIL
    )
    expect(moveVideoIndexFirst(file)).toBe(file)
  })

  it('returns the file as is for an offset one byte before the first mdat box', () => {
    const { file } = build([ftyp()], at => [stco(at, at - 9)])
    expect(moveVideoIndexFirst(file)).toBe(file)
  })
})

describe('moveVideoIndexFirst, damaged boxes', () => {
  it('returns the file as is when a box of the moov runs one byte past its end', () => {
    const file = cat(
      ftyp(),
      box('mdat', mdatPayload()),
      box('moov', box('mvhd', new Uint8Array(20)), cat(u32(9), text('free')))
    )
    expect(moveVideoIndexFirst(file)).toBe(file)
  })

  it('returns the file as is when a chunk table has no room for its count', () => {
    const file = cat(
      ftyp(),
      box('mdat', mdatPayload()),
      moov(box('stco', new Uint8Array(7)))
    )
    expect(moveVideoIndexFirst(file)).toBe(file)
  })

  it('returns the file as is when a 64-bit size has fewer than 16 bytes to read', () => {
    const cut = cat(
      lastIndexFile().file,
      u32(1),
      text('free'),
      new Uint8Array(7)
    )
    expect(moveVideoIndexFirst(cut)).toBe(cut)
  })
})
