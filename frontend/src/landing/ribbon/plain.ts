/**
 * Draws the same band as Ribbon.ts without a graphics card, on an ordinary canvas: many short pieces, each with
 * the light of the satin worked out for a few places across it. Many browsers and shared computers need this.
 */
import type { Drop, Sprite } from './Ribbon'
import { POINTS, clamp, type Line } from './shapes'

/** Pieces between two points of the line, and places across the band where the light is worked out. */
const PARTS = 3
const ACROSS = [-1, -0.8, -0.3, 0.3, 0.8, 1]
const COUNT = (POINTS - 3) * PARTS

/** How strong the light is that runs along the band. Ribbon.ts uses it too. */
export const GLOW = 0.34

type Piece = {
  z: number
  /** The middle, half the visible width, and the direction across the band. */
  x: number
  y: number
  half: number
  acrossX: number
  acrossY: number
  at: number
}

const curve = (a: number, b: number, c: number, d: number, t: number) =>
  b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))

const toLight = (x: number, y: number, z: number) => {
  const long = Math.hypot(x, y, z)
  return [x / long, y / long, z / long] as const
}
const LIGHT = toLight(-0.45, -0.85, 0.8)
const HALF = toLight(LIGHT[0], LIGHT[1], LIGHT[2] + 1)

/** A soft round spot, stretched to the shadow of each picture. */
function makeSpot() {
  const spot = document.createElement('canvas')
  spot.width = spot.height = 64
  const paper = spot.getContext('2d')!
  const fade = paper.createRadialGradient(32, 32, 0, 32, 32, 32)
  for (let i = 0; i <= 8; i++) {
    fade.addColorStop(i / 8, `rgb(8 3 56 / ${Math.max(0, 1 - (i / 8) ** 2) ** 1.6})`)
  }
  paper.fillStyle = fade
  paper.fillRect(0, 0, 64, 64)
  return spot
}

export class PlainPainter {
  /** Fewer dots than with a graphics card, because each one is worked out by the processor. */
  get sharpness() {
    return Math.min(window.devicePixelRatio || 1, window.innerWidth < 760 ? 2 : 1.25)
  }
  readonly isReady = true
  hasPictures = false
  private spot = makeSpot()
  /** The file with all pictures in three sizes, so that small ones stay smooth. */
  private images: HTMLCanvasElement[] = []
  private pieces: Piece[] = Array.from({ length: COUNT + 1 }, () => ({
    z: 0,
    x: 0,
    y: 0,
    half: 0,
    acrossX: 0,
    acrossY: 0,
    at: 0,
  }))

  constructor(
    private view: number,
    pictures: string
  ) {
    void this.load(pictures)
  }

  private async load(pictures: string) {
    try {
      const image = new Image()
      image.src = pictures
      await image.decode()
      this.images = [1, 2, 4].map((by) => {
        const copy = document.createElement('canvas')
        copy.width = image.naturalWidth / by
        copy.height = image.naturalHeight / by
        const paper = copy.getContext('2d')!
        paper.imageSmoothingQuality = 'high'
        paper.drawImage(image, 0, 0, copy.width, copy.height)
        return copy
      })
      this.hasPictures = true
    } catch (problem) {
      console.warn('The pictures of the services did not load.', problem)
    }
  }

  draw(
    paper: CanvasRenderingContext2D,
    width: number,
    height: number,
    line: Line,
    time: number,
    drop: Drop,
    sprites: Sprite[]
  ) {
    const { view, pieces } = this
    const { place, look } = line
    paper.setTransform(this.sharpness, 0, 0, this.sharpness, 0, 0)
    paper.globalCompositeOperation = 'source-over'
    paper.clearRect(0, 0, width, height)

    /** Things in front of the page look bigger, as in Ribbon.ts. */
    const near = (z: number) => view / (view - z)
    const onPage = (x: number, y: number, z: number) =>
      [width / 2 + (x - width / 2) * near(z), height / 2 + (y - height / 2) * near(z)] as const
    const pick = (from: Float32Array, at: number, part: number) => {
      const i = Math.min(Math.floor(at), POINTS - 3)
      const n = i * 4 + part
      return curve(from[n - 4]!, from[n]!, from[n + 4]!, from[n + 8]!, at - i)
    }

    for (const [n, piece] of pieces.entries()) {
      piece.at = 1 + n / PARTS
      piece.z = pick(place, piece.at, 2)
      ;[piece.x, piece.y] = onPage(pick(place, piece.at, 0), pick(place, piece.at, 1), piece.z)
      const wide = Math.max(0, pick(look, piece.at, 3))
      const thick = Math.min(wide * 0.15, 6.5)
      const lean = pick(place, piece.at, 3)
      piece.half = ((wide - thick) * Math.abs(Math.cos(lean)) + thick) * near(piece.z)
    }
    for (const [n, piece] of pieces.entries()) {
      const before = pieces[Math.max(0, n - 1)]!
      const after = pieces[Math.min(COUNT, n + 1)]!
      const long = Math.hypot(after.x - before.x, after.y - before.y) || 1
      piece.acrossX = -(after.y - before.y) / long
      piece.acrossY = (after.x - before.x) / long
    }

    // The shadow: the whole band again, a little lower, from the wide pale edge to the dark middle. The page is
    // white, so the layers are solid: very thin ones would lose their colour.
    const layers = 12
    const shadow = [23, 10, 107]
    for (let layer = 0; layer < layers; layer++) {
      const more = drop.soft * (1 - (layer + 0.5) / layers) - drop.soft * 0.2
      paper.beginPath()
      for (const side of [1, -1]) {
        for (let k = 0; k <= COUNT; k++) {
          const { x, y, half, acrossX, acrossY } = pieces[side > 0 ? k : COUNT - k]!
          const reach = half > 0.5 ? Math.max(0, half + more * clamp(half / 7)) * side : 0
          paper.lineTo(x + drop.x + acrossX * reach, y + drop.y + acrossY * reach)
        }
      }
      paper.fillStyle = `rgb(${shadow.map((c) => (255 + (c - 255) * drop.shade * ((layer + 1) / layers)).toFixed(1)).join(' ')})`
      paper.fill()
    }

    // From the back to the front, so that the upper band covers the lower one and the pictures on it.
    const order: { z: number; n?: number; sprite?: Sprite }[] = []
    for (let n = 0; n < COUNT; n++) {
      const a = pieces[n]!
      const b = pieces[n + 1]!
      const edge = Math.max(a.half, b.half)
      if (edge < 0.4) continue
      if (Math.max(a.x, b.x) + edge < 0 || Math.min(a.x, b.x) - edge > width) continue
      if (Math.max(a.y, b.y) + edge < 0 || Math.min(a.y, b.y) - edge > height) continue
      order.push({ z: (a.z + b.z) / 2, n })
    }
    if (this.hasPictures) for (const sprite of sprites) order.push({ z: sprite.z, sprite })
    order.sort((a, b) => a.z - b.z)
    for (const { n, sprite } of order) {
      if (sprite) this.stamp(paper, sprite, onPage, near(sprite.z))
      else this.piece(paper, n!, place, look, pick, time, drop.glint ?? 1)
    }
  }

  private piece(
    paper: CanvasRenderingContext2D,
    n: number,
    place: Float32Array,
    look: Float32Array,
    pick: (from: Float32Array, at: number, part: number) => number,
    time: number,
    glint: number
  ) {
    const a = this.pieces[n]!
    const b = this.pieces[n + 1]!
    const at = (a.at + b.at) / 2
    const lean = pick(place, at, 3)
    const aheadZ = pick(place, b.at, 2) - pick(place, a.at, 2)
    const long = Math.hypot(b.x - a.x, b.y - a.y, aheadZ) || 1
    const ahead = [(b.x - a.x) / long, (b.y - a.y) / long, aheadZ / long] as const
    const sideX = a.acrossX * Math.cos(lean)
    const sideY = a.acrossY * Math.cos(lean)
    const sideZ = Math.sin(lean)
    // Straight out of the band, towards the reader.
    let outX = ahead[1] * sideZ - ahead[2] * sideY
    let outY = ahead[2] * sideX - ahead[0] * sideZ
    let outZ = ahead[0] * sideY - ahead[1] * sideX
    const size = (Math.hypot(outX, outY, outZ) || 1) * (outZ < 0 ? -1 : 1)
    outX /= size
    outY /= size
    outZ /= size
    const thread = ahead[0] * HALF[0] + ahead[1] * HALF[1] + ahead[2] * HALF[2]
    const run = ((((at / 34 - time * 0.13) % 1) + 1) % 1) - 0.5
    const flow = glint * Math.exp(-run * run * 110)
    const colour = [pick(look, at, 0), pick(look, at, 1), pick(look, at, 2)]

    const x = (a.x + b.x) / 2
    const y = (a.y + b.y) / 2
    const half = Math.max(a.half, b.half)
    const fill = paper.createLinearGradient(
      x - a.acrossX * half,
      y - a.acrossY * half,
      x + a.acrossX * half,
      y + a.acrossY * half
    )
    for (const across of ACROSS) {
      const bend = across * (Math.abs(across) === 1 ? 0.9 : 0.3)
      const nx = outX + sideX * bend
      const ny = outY + sideY * bend
      const nz = outZ + sideZ * bend
      const l = Math.hypot(nx, ny, nz)
      const lit = Math.max(0, (nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) / l)
      const edge = Math.max(0, (nx * HALF[0] + ny * HALF[1] + nz * HALF[2]) / l) ** 30
      const satin =
        Math.max(1 - thread * thread, 0) ** 9 * (1 - 0.5 * across * across) * Math.max(nz / l, 0)
      const shine = edge * 0.16 + satin * 0.13 + flow * (1 - 0.55 * across * across) * GLOW
      const base = 0.76 + 0.28 * lit + 0.14 * satin
      const [red, green, blue] = [0.62, 0.78, 1].map((white, i) =>
        Math.round(clamp(colour[i]! * base + white * shine) * 255)
      )
      fill.addColorStop((across + 1) / 2, `rgb(${red} ${green} ${blue})`)
    }
    // Each piece reaches a little over the next one, so that no gaps show between them.
    const over = 0.7
    const moreX = ((b.x - a.x) / long) * over
    const moreY = ((b.y - a.y) / long) * over
    paper.fillStyle = fill
    paper.beginPath()
    paper.moveTo(a.x - moreX + a.acrossX * a.half, a.y - moreY + a.acrossY * a.half)
    paper.lineTo(b.x + moreX + b.acrossX * b.half, b.y + moreY + b.acrossY * b.half)
    paper.lineTo(b.x + moreX - b.acrossX * b.half, b.y + moreY - b.acrossY * b.half)
    paper.lineTo(a.x - moreX - a.acrossX * a.half, a.y - moreY - a.acrossY * a.half)
    paper.fill()
  }

  private stamp(
    paper: CanvasRenderingContext2D,
    s: Sprite,
    onPage: (x: number, y: number, z: number) => readonly [number, number],
    scale: number
  ) {
    if (s.opacity <= 0.01 || s.size <= 1) return
    const [shadowX, shadowY] = onPage(s.shadow.x, s.shadow.y, s.z)
    const wide = s.shadow.width * scale
    const high = s.shadow.height * scale
    paper.globalAlpha = s.shadow.opacity * s.opacity
    paper.drawImage(this.spot, shadowX - wide / 2, shadowY - high / 2, wide, high)

    const [x, y] = onPage(s.x, s.y, s.z)
    const size = s.size * scale
    const full = this.images[0]!.width / 4
    const image = this.images[size * 4 <= full * 1.2 ? 2 : size * 2 <= full * 1.2 ? 1 : 0]!
    const cell = image.width / 4
    paper.save()
    paper.globalAlpha = s.opacity
    paper.translate(x, y)
    paper.scale(s.facing || 0.001, 1)
    paper.drawImage(
      image,
      (s.cell % 4) * cell,
      Math.floor(s.cell / 4) * cell,
      cell,
      cell,
      -size / 2,
      -size / 2,
      size,
      size
    )
    paper.restore()
    paper.globalAlpha = 1
  }
}
