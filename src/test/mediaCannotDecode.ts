// jsdom never loads a media file and never fires an event, so a probe of a
// video waited its real 10 s timeout. A browser that cannot decode a file
// fires `error`: a detached element with an `onerror` handler, the probe of
// mediaInfo.ts, gets it. A player in the page, or a spec that spies the setter
// of src, drives its events itself.
if (typeof HTMLMediaElement !== 'undefined') {
  const original = Object.getOwnPropertyDescriptor(
    HTMLMediaElement.prototype,
    'src'
  )
  if (original) {
    Object.defineProperty(HTMLMediaElement.prototype, 'src', {
      ...original,
      set(this: HTMLMediaElement, value: string) {
        original.set?.call(this, value)
        if (this.isConnected || !this.onerror) return
        setTimeout(() => {
          this.dispatchEvent(new Event('error'))
        }, 0)
      }
    })
  }
}
