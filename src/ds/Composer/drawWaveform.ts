export const BAR_STEP_MS = 55
export const BAR_GAP = 4
const BAR_WIDTH = 2
const MIN_BAR_HEIGHT = 3
const FADE_PX = 40

export const barsThatFit = (width: number): number =>
  Math.ceil(width / BAR_GAP) + 1

export function drawWaveform(
  canvas: HTMLCanvasElement,
  context: CanvasRenderingContext2D,
  bars: readonly number[],
  shift: number
): void {
  const ratio = window.devicePixelRatio || 1
  const { clientWidth: width, clientHeight: height } = canvas
  const pixelWidth = Math.round(width * ratio)
  const pixelHeight = Math.round(height * ratio)
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth
    canvas.height = pixelHeight
  }
  context.setTransform(ratio, 0, 0, ratio, 0, 0)
  context.clearRect(0, 0, width, height)
  context.fillStyle = getComputedStyle(canvas).color
  const count = Math.min(bars.length, barsThatFit(width))
  for (let age = 0; age < count; age += 1) {
    const x = width - BAR_WIDTH - age * BAR_GAP - shift
    const barHeight = Math.max(
      MIN_BAR_HEIGHT,
      (bars[bars.length - 1 - age] ?? 0) * (height - 4)
    )
    context.globalAlpha = Math.min(1, Math.max(0, x / FADE_PX))
    context.beginPath()
    context.roundRect(x, (height - barHeight) / 2, BAR_WIDTH, barHeight, 1)
    context.fill()
  }
  context.globalAlpha = 1
}
