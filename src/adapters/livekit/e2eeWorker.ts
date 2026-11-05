/** The worker of the media encryption; apart: Jest cannot load `import.meta`. */
export const newE2eeWorker = (): Worker =>
  new Worker(new URL('livekit-client/e2ee-worker', import.meta.url))
