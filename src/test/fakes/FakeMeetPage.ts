/**
 * The page of Meet `/embed/<room>` (twake-meet-embed v1), played from the
 * parent for jsdom: it finds the iframe the adapter drew,
 * records what the adapter posts to it, and answers as Meet would, as a
 * `message` event of the window of Chat whose `source` is the iframe.
 * jsdom loads nothing in an iframe, so this stands for the page.
 */
export interface PostedToMeet {
  data: unknown
  targetOrigin: unknown
}

export class FakeMeetPage {
  /** Every `postMessage` the adapter made to the frame, in order. */
  readonly posted: PostedToMeet[] = []
  /** Every iframe seen, in the order drawn (a reopen adds one). */
  readonly #frames: HTMLIFrameElement[] = []
  readonly #windows = new Map<HTMLIFrameElement, Window>()

  constructor(
    /** Where the adapter draws (the document body in the specs). */
    private readonly root: ParentNode,
    /** The origin Meet answers from. */
    readonly origin = 'https://meet.test'
  ) {}

  /** The iframe in the container now, or null. Spies on its window once. */
  frame(): HTMLIFrameElement | null {
    const frame = this.root.querySelector('iframe')
    if (frame && !this.#frames.includes(frame)) {
      this.#frames.push(frame)
      const target = frame.contentWindow
      if (!target) throw new Error('the iframe has no window')
      this.#windows.set(frame, target)
      jest.spyOn(target, 'postMessage').mockImplementation((data, origin) => {
        this.posted.push({ data, targetOrigin: origin })
      })
    }
    return frame
  }

  /** The window of the nth iframe drawn, even after it was removed. */
  windowOf(index: number): Window {
    const found = this.#frames[index]
    const target = found && this.#windows.get(found)
    if (!target) throw new Error(`no frame ${String(index)}`)
    return target
  }

  /** What the adapter posted of one type. */
  postedOf(type: string): PostedToMeet[] {
    return this.posted.filter(
      ({ data }) =>
        typeof data === 'object' &&
        data !== null &&
        (data as { type?: unknown }).type === type
    )
  }

  /** A message of the protocol from the page (default: the frame drawn last). */
  say(
    type: string,
    fields: Record<string, unknown> = {},
    from: { origin?: string; source?: Window | null; envelope?: object } = {}
  ): void {
    this.frame()
    const last = this.#frames.at(-1)
    const drawn = last ? this.#windows.get(last) : undefined
    const source = from.source === undefined ? (drawn ?? null) : from.source
    this.send(
      { source: 'twake-meet-embed', v: 1, type, ...fields, ...from.envelope },
      { origin: from.origin ?? this.origin, source }
    )
  }

  /** Any data, any origin, any source: for the messages to ignore. */
  send(data: unknown, from: { origin?: string; source?: Window | null }): void {
    window.dispatchEvent(
      new MessageEvent('message', {
        data,
        origin: from.origin ?? this.origin,
        source: from.source ?? null
      })
    )
  }

  ready(): void {
    this.say('ready')
  }
  joined(): void {
    this.say('joined')
  }
  left(reason = 'user'): void {
    this.say('left', { reason })
  }
  error(code: string): void {
    this.say('error', { code })
  }
}
