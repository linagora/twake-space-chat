;(() => {
  const devices = navigator.mediaDevices
  if (!devices) return
  const device = (kind, deviceId, label) => ({
    kind,
    deviceId,
    label,
    groupId: deviceId
  })
  devices.enumerateDevices = () =>
    Promise.resolve([
      device('audioinput', 'default', 'Fake microphone'),
      device('audioinput', 'fake-usb', 'Fake USB microphone'),
      device('audiooutput', 'default', 'Fake speaker'),
      device('videoinput', 'fake-camera', 'Fake camera')
    ])
  const answerDevice = (track, constraint, fallback) => {
    const asked = constraint && constraint.deviceId
    const deviceId = (asked && asked.exact) || asked || fallback
    const getSettings = track.getSettings.bind(track)
    track.getSettings = () => ({ ...getSettings(), deviceId })
    return track
  }
  devices.getUserMedia = constraints => {
    const stream = new MediaStream()
    if (constraints && constraints.audio) {
      const audio = new AudioContext()
      const tone = audio.createOscillator()
      const out = audio.createMediaStreamDestination()
      tone.connect(out)
      tone.start()
      out.stream
        .getAudioTracks()
        .forEach(track =>
          stream.addTrack(answerDevice(track, constraints.audio, 'default'))
        )
    }
    if (constraints && constraints.video) {
      const canvas = document.createElement('canvas')
      canvas.width = 320
      canvas.height = 180
      const context = canvas.getContext('2d')
      let hue = 0
      setInterval(() => {
        hue = (hue + 10) % 360
        context.fillStyle = `hsl(${String(hue)}, 60%, 50%)`
        context.fillRect(0, 0, canvas.width, canvas.height)
      }, 100)
      canvas
        .captureStream(10)
        .getVideoTracks()
        .forEach(track =>
          stream.addTrack(answerDevice(track, constraints.video, 'fake-camera'))
        )
    }
    return Promise.resolve(stream)
  }
  devices.getDisplayMedia = () => {
    const canvas = document.createElement('canvas')
    canvas.width = 1280
    canvas.height = 720
    const context = canvas.getContext('2d')
    setInterval(() => {
      context.fillStyle = `hsl(${String(Date.now() % 360)}, 40%, 40%)`
      context.fillRect(0, 0, canvas.width, canvas.height)
    }, 100)
    return Promise.resolve(canvas.captureStream(10))
  }
})()
