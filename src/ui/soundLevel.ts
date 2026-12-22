export interface SoundLevel {
  read: () => number
  close: () => void
}

// Soft curve: normal speech fills most of the height, a loud voice never clips.
const SPEECH_GAIN = 8
const FFT_SIZE = 1024

const silence: SoundLevel = { read: () => 0, close: () => undefined }

export function openSoundLevel(stream: MediaStream): SoundLevel {
  let context: AudioContext | null = null
  try {
    const opened = new AudioContext()
    context = opened
    const analyser = opened.createAnalyser()
    analyser.fftSize = FFT_SIZE
    opened.createMediaStreamSource(stream).connect(analyser)
    void opened.resume().catch(() => undefined)
    const samples = new Float32Array(analyser.fftSize)
    return {
      read: () => {
        analyser.getFloatTimeDomainData(samples)
        let sum = 0
        for (const sample of samples) sum += sample * sample
        return 1 - Math.exp(-Math.sqrt(sum / samples.length) * SPEECH_GAIN)
      },
      close: () => {
        void opened.close().catch(() => undefined)
      }
    }
  } catch {
    void context?.close().catch(() => undefined)
    return silence
  }
}
