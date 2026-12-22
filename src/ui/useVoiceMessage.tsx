import { useEffect, useRef, useState, type ReactElement } from 'react'

import { computeWaveform, MAX_VOICE_MS } from '@/domain/attachment'
import { formatDuration } from '@/domain/format'
import type * as RecordingBarModule from '@/ds/Composer/RecordingBar'

import { useChatApp } from './chatAppContext'
import { onLoadFailed } from './lazyPanels'
import { problemOf } from './outgoingFiles'
import type * as SoundLevelModule from './soundLevel'
import type { SoundLevel } from './soundLevel'
import { useI18n } from './useI18n'

const MIME_TYPES = [
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/webm;codecs=opus'
]
const EXTENSIONS: Partial<Record<string, string>> = {
  'audio/mp4': 'm4a',
  'audio/ogg': 'ogg',
  'audio/webm': 'webm'
}

interface Recording {
  recorder: MediaRecorder
  chunks: Blob[]
  startedAt: number
  limit: number
  sound: SoundLevel
}

const loadRecordingBar = (): Promise<
  [typeof RecordingBarModule, typeof SoundLevelModule]
> => Promise.all([import('@/ds/Composer/RecordingBar'), import('./soundLevel')])

function mayRecord(): boolean {
  const { featurePolicy } = document as Document & {
    featurePolicy?: { allowsFeature: (feature: string) => boolean }
  }
  return (
    typeof MediaRecorder !== 'undefined' &&
    (featurePolicy?.allowsFeature('microphone') ?? true)
  )
}

async function readWaveform(data: ArrayBuffer): Promise<number[]> {
  let context: AudioContext | null = null
  try {
    context = new AudioContext()
    const sound = await context.decodeAudioData(data.slice(0))
    return computeWaveform(sound.getChannelData(0))
  } catch {
    return []
  } finally {
    void context?.close()
  }
}

const stopTracks = (recorder: MediaRecorder): void => {
  for (const track of recorder.stream.getTracks()) track.stop()
}

const focusTestId = (testId: string): void => {
  requestAnimationFrame(() => {
    document.querySelector<HTMLElement>(`[data-testid="${testId}"]`)?.focus()
  })
}

export function useVoiceMessage(
  roomId: string,
  report: (problem: string | null) => void
): {
  button: { label: string; disabledReason: string | null; onClick: () => void }
  recorder: ReactElement | null
} {
  const { t, lang } = useI18n()
  const { app } = useChatApp()
  const recording = useRef<Recording | null>(null)
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [now, setNow] = useState(0)
  const [Bar, setBar] = useState<typeof RecordingBarModule.RecordingBar | null>(
    null
  )
  const attempt = useRef(0)

  useEffect(() => {
    if (startedAt === null) return
    const timer = setInterval(() => {
      setNow(Date.now())
    }, 1000)
    return () => {
      clearInterval(timer)
    }
  }, [startedAt])

  useEffect(() => {
    const holder = recording
    const attempts = attempt
    return () => {
      attempts.current += 1
      const current = holder.current
      holder.current = null
      if (!current) return
      clearTimeout(current.limit)
      current.sound.close()
      current.recorder.stop()
      stopTracks(current.recorder)
    }
  }, [roomId])

  const stop = (): Promise<{ blob: Blob; duration: number } | null> => {
    const current = recording.current
    recording.current = null
    setStartedAt(null)
    if (!current) return Promise.resolve(null)
    clearTimeout(current.limit)
    current.sound.close()
    const duration = Math.min(Date.now() - current.startedAt, MAX_VOICE_MS)
    return new Promise(resolve => {
      current.recorder.addEventListener(
        'stop',
        () => {
          stopTracks(current.recorder)
          resolve({
            blob: new Blob(current.chunks, { type: current.recorder.mimeType }),
            duration
          })
        },
        { once: true }
      )
      current.recorder.stop()
    })
  }

  const send = async (isAtLimit: boolean): Promise<void> => {
    const sound = await stop()
    focusTestId('composer-input')
    if (!sound) return
    app.tracking.trackUiAction({
      name: 'voice_message_sent',
      roomId,
      durationMs: sound.duration,
      isAtLimit,
      input: 'pointer'
    })
    const mimeType = sound.blob.type.replace(/;.*/, '') || 'audio/webm'
    const data = await sound.blob.arrayBuffer()
    const name = `${t('voice.fileName')}.${EXTENSIONS[mimeType] ?? 'webm'}`
    const result = await app.attachments.sendAttachment(
      roomId,
      {
        name,
        mimeType,
        data: new Uint8Array(data),
        duration: sound.duration,
        voice: { waveform: await readWaveform(data) }
      },
      { input: 'pointer' }
    )
    if (result.ok) return
    report(
      problemOf(
        t,
        result.error,
        name,
        lang,
        'maxSize' in result ? result.maxSize : null
      )
    )
  }

  const cancel = (): void => {
    void stop()
    app.tracking.trackUiAction({
      name: 'voice_recording_cancelled',
      roomId,
      input: 'pointer'
    })
    focusTestId('composer-input')
  }

  const start = async (): Promise<void> => {
    report(null)
    attempt.current += 1
    const id = attempt.current
    let loaded: Awaited<ReturnType<typeof loadRecordingBar>>
    try {
      loaded = await loadRecordingBar()
    } catch (error) {
      onLoadFailed(error)
      report(t('common.panelLoadFailed'))
      return
    }
    if (attempt.current !== id) return
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (error) {
      const missing =
        error instanceof DOMException && error.name === 'NotFoundError'
      report(t(missing ? 'voice.noMicrophone' : 'voice.denied'))
      return
    }
    if (attempt.current !== id) {
      for (const track of stream.getTracks()) track.stop()
      return
    }
    const mimeType = MIME_TYPES.find(type =>
      MediaRecorder.isTypeSupported(type)
    )
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : {})
    const chunks: Blob[] = []
    recorder.addEventListener('dataavailable', event => {
      chunks.push(event.data)
    })
    recorder.start()
    const begin = Date.now()
    recording.current = {
      recorder,
      chunks,
      sound: loaded[1].openSoundLevel(stream),
      startedAt: begin,
      limit: window.setTimeout(() => {
        void send(true)
      }, MAX_VOICE_MS)
    }
    setBar(() => loaded[0].RecordingBar)
    setStartedAt(begin)
    setNow(begin)
    app.tracking.trackUiAction({
      name: 'voice_recording_started',
      roomId,
      input: 'pointer'
    })
    focusTestId('voice-send')
  }

  const elapsed = formatDuration(Math.max(0, now - (startedAt ?? now)))
  const recorder =
    startedAt === null || !Bar ? null : (
      <Bar
        time={elapsed}
        recordingLabel={t('voice.recording', { time: elapsed })}
        cancelLabel={t('common.cancel')}
        cancelTooltip={t('voice.cancel')}
        sendLabel={t('common.send')}
        sendTooltip={t('voice.send')}
        readLevel={() => recording.current?.sound.read() ?? 0}
        onCancel={cancel}
        onSend={() => {
          void send(false)
        }}
      />
    )

  return {
    button: {
      label: t('voice.record'),
      disabledReason: mayRecord() ? null : t('voice.notAllowed'),
      onClick: () => {
        void start()
      }
    },
    recorder
  }
}
