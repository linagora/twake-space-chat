import { useEffect, useRef, useState, type ReactElement } from 'react'

import { Cross, Icon, Send } from '@linagora/twake-icons'
import { Typography } from '@linagora/twake-mui'

import { computeWaveform, MAX_VOICE_MS } from '@/domain/attachment'
import { formatDuration } from '@/domain/format'
import { IconAction } from '@/ds/IconAction/IconAction'
import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { useI18n } from './useI18n'

/**
 * What the browser records, first the format every client plays (AAC, as
 * the Flutter client on a phone), then Opus (D54).
 */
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
}

/**
 * False where the page may not record: no MediaRecorder, or a frame without
 * `allow="microphone"` (Twake Space, D54). Browsers without Feature Policy
 * say nothing: the refusal of `getUserMedia` then speaks.
 */
function mayRecord(): boolean {
  const { featurePolicy } = document as Document & {
    featurePolicy?: { allowsFeature: (feature: string) => boolean }
  }
  return (
    typeof MediaRecorder !== 'undefined' &&
    (featurePolicy?.allowsFeature('microphone') ?? true)
  )
}

/** The waveform of the recording, empty when the browser cannot decode it. */
async function readWaveform(data: ArrayBuffer): Promise<number[]> {
  const context = new AudioContext()
  try {
    // decodeAudioData takes the buffer: give it a copy
    const sound = await context.decodeAudioData(data.slice(0))
    return computeWaveform(sound.getChannelData(0))
  } catch {
    return []
  } finally {
    void context.close()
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

/**
 * A voice message (D54): `button` is the microphone of the composer (the round button, while empty);
 * `recorder` the bar shown in its place while recording, with the time,
 * Cancel and Send. It stops and sends by itself at 30 minutes. A refused
 * microphone or a failed upload goes to `report` in words.
 */
export function useVoiceMessage(
  roomId: string,
  report: (problem: string | null) => void
): {
  button: { label: string; disabledReason: string | null; onClick: () => void }
  recorder: ReactElement | null
} {
  const { t } = useI18n()
  const { app } = useChatApp()
  const recording = useRef<Recording | null>(null)
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [now, setNow] = useState(0)

  // The time recorded, once a second
  useEffect(() => {
    if (startedAt === null) return
    const timer = setInterval(() => {
      setNow(Date.now())
    }, 1000)
    return () => {
      clearInterval(timer)
    }
  }, [startedAt])

  // Leaving the room drops a recording and frees the microphone
  useEffect(() => {
    const holder = recording
    return () => {
      const current = holder.current
      holder.current = null
      if (!current) return
      clearTimeout(current.limit)
      current.recorder.stop()
      stopTracks(current.recorder)
    }
  }, [roomId])

  /** Stops the recording; its sound, or null when nothing was recording. */
  const stop = (): Promise<{ blob: Blob; duration: number } | null> => {
    const current = recording.current
    recording.current = null
    setStartedAt(null)
    if (!current) return Promise.resolve(null)
    clearTimeout(current.limit)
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
      result.error === 'too_large'
        ? t('chat.tooLarge', { name })
        : result.error === 'room_not_ready'
          ? t('chat.notReady')
          : t('chat.sendFailed', { reason: describeError(t, result.error) })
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
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (error) {
      // Allowed, but no device to open: not a refusal of the user
      const missing =
        error instanceof DOMException && error.name === 'NotFoundError'
      report(t(missing ? 'voice.noMicrophone' : 'voice.denied'))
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
      startedAt: begin,
      limit: window.setTimeout(() => {
        void send(true)
      }, MAX_VOICE_MS)
    }
    setStartedAt(begin)
    setNow(begin)
    app.tracking.trackUiAction({
      name: 'voice_recording_started',
      roomId,
      input: 'pointer'
    })
    focusTestId('voice-send')
  }

  const recorder =
    startedAt === null ? null : (
      <Stack
        direction="row"
        align="center"
        gap={1}
        paddingX={3}
        paddingY={2}
        data-testid="voice-recorder"
      >
        <IconAction
          label={t('voice.cancel')}
          data-testid="voice-cancel"
          onClick={cancel}
        >
          <Icon icon={Cross} />
        </IconAction>
        <Stack grow>
          <Typography variant="body2" data-testid="voice-elapsed">
            {t('voice.recording', {
              time: formatDuration(Math.max(0, now - startedAt))
            })}
          </Typography>
        </Stack>
        <IconAction
          label={t('voice.send')}
          data-testid="voice-send"
          onClick={() => {
            void send(false)
          }}
        >
          <Icon icon={Send} />
        </IconAction>
      </Stack>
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
