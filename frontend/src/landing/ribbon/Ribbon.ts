/**
 * Draws the satin band, its shadow and the pictures that ride on it, with WebGL 2 and no library.
 * Without a graphics card, plain.ts draws the same with an ordinary canvas.
 * It only draws. What the band looks like at a moment is worked out in shapes.ts.
 *
 * Getting WebGL ready takes a browser up to half a second, so the whole page shares one surface that is never
 * shown itself. Each Ribbon lets it draw, and copies the result to its own canvas.
 */
import pictures from '../images/services.webp'
import { GLOW, PlainPainter } from './plain'
import { POINTS, type Line } from './shapes'

/** How far the reader is from the page, in pixels. Things in front of the page look bigger. */
const VIEW = 1700
/** Dots for each pixel. More than two cannot be seen, but take time. */
const sharpest = () => Math.min(window.devicePixelRatio || 1, 2)
const nextFrame = () => new Promise((done) => requestAnimationFrame(done))

/** A picture on the band. `cell` is its place in the picture file, 4 across and 3 down. */
export type Sprite = {
  cell: number
  x: number
  y: number
  z: number
  size: number
  /** 1 is as drawn, -1 is mirrored. In between it turns like a sheet of paper. */
  facing: number
  opacity: number
  shadow: { x: number; y: number; width: number; height: number; opacity: number }
}

/** The shadow of the band: how far it falls, how soft and how dark it is. */
export type Drop = {
  x: number
  y: number
  soft: number
  shade: number
  /** The light that keeps running along the band: 1 as usual, 0 for none. */
  glint?: number
}

const common = `#version 300 es
precision highp float;
uniform vec2 uPage;
vec4 project(vec3 p) {
  vec2 q = p.xy - uPage * .5;
  float w = (${VIEW.toFixed(1)} - p.z) / ${VIEW.toFixed(1)};
  return vec4(q.x / (uPage.x * .5), -q.y / (uPage.y * .5), -p.z / 3000. * w, w);
}`

const onLine = `
uniform highp sampler2D uLine;
layout(location = 0) in float aAlong;
vec4 point(int i, int row) { return texelFetch(uLine, ivec2(clamp(i, 0, ${POINTS - 1}), row), 0); }
struct Here { vec3 at; vec3 ahead; float lean; vec4 look; };
Here here() {
  int i = int(floor(aAlong)); float t = aAlong - float(i);
  vec4 a = point(i - 1, 0), b = point(i, 0), c = point(i + 1, 0), d = point(i + 2, 0);
  vec4 p = b + .5 * t * (c - a + t * (2. * a - 5. * b + 4. * c - d + t * (3. * (b - c) + d - a)));
  vec4 v = .5 * (c - a) + t * (2. * a - 5. * b + 4. * c - d) + 1.5 * t * t * (3. * (b - c) + d - a);
  a = point(i - 1, 1); b = point(i, 1); c = point(i + 1, 1); d = point(i + 2, 1);
  vec4 look = b + .5 * t * (c - a + t * (2. * a - 5. * b + 4. * c - d + t * (3. * (b - c) + d - a)));
  return Here(p.xyz, normalize(v.xyz), p.w, max(look, 0.));
}`

const bandVertex = `${common}${onLine}
layout(location = 1) in vec3 aSection; // across, and the direction the surface faces: sideways and outward
out vec3 vFacing; out vec3 vAhead; out vec3 vColour; out float vAlong; out float vAcross;
void main() {
  Here h = here();
  float width = h.look.a, thick = min(width * .15, 6.5);
  vec2 aside = normalize(vec2(-h.ahead.y, h.ahead.x) + 1e-5);
  vec3 side = vec3(aside * cos(h.lean), sin(h.lean));
  vec3 out3 = normalize(cross(h.ahead, side));
  side = cross(out3, h.ahead);
  vec3 p = h.at + side * (aSection.x * max(width - thick, 0.) + aSection.y * thick) + out3 * aSection.z * thick;
  // The flat face counts as slightly rounded, so light runs softly over it.
  vFacing = side * (aSection.y + aSection.x * .3 * abs(aSection.z)) + out3 * aSection.z;
  vAhead = h.ahead; vColour = h.look.rgb; vAlong = aAlong; vAcross = aSection.x;
  gl_Position = project(p);
}`

const bandFragment = `#version 300 es
precision highp float;
uniform float uTime; uniform float uGlint;
in vec3 vFacing; in vec3 vAhead; in vec3 vColour; in float vAlong; in float vAcross;
out vec4 colour;
void main() {
  vec3 n = normalize(vFacing);
  vec3 light = normalize(vec3(-.45, -.85, .8));
  vec3 half1 = normalize(light + vec3(0., 0., 1.));
  float lit = max(dot(n, light), 0.);
  float edge = pow(max(dot(n, half1), 0.), 30.);
  // Satin shines where its threads run across the light, so the shine moves when the band bends.
  float thread = dot(normalize(vAhead), half1);
  float satin = pow(max(1. - thread * thread, 0.), 9.) * (1. - .5 * vAcross * vAcross) * max(n.z, 0.);
  // A soft light that keeps running along the band.
  float run = fract(vAlong / 34. - uTime * .13) - .5;
  float flow = uGlint * exp(-run * run * 110.) * (1. - .55 * vAcross * vAcross);
  vec3 c = vColour * (.76 + .28 * lit + .14 * satin) + vec3(.62, .78, 1.) * (edge * .16 + satin * .13 + flow * ${GLOW});
  colour = vec4(min(c, 1.), 1.);
}`

const shadeVertex = `${common}${onLine}
layout(location = 1) in float aAcross;
uniform vec3 uDrop; // right, down and behind
uniform float uSoft;
out float vAcross; out float vPart;
void main() {
  Here h = here();
  vec2 aside = normalize(vec2(-h.ahead.y, h.ahead.x) + 1e-5);
  float solid = h.look.a * mix(1., abs(cos(h.lean)), .8), reach = solid + uSoft * smoothstep(0., 14., h.look.a);
  vAcross = aAcross; vPart = solid / max(reach, 1.);
  gl_Position = project(h.at + vec3(aside * aAcross * reach, 0.) + uDrop);
}`

const shadeFragment = `#version 300 es
precision highp float;
uniform float uShade;
in float vAcross; in float vPart;
out vec4 colour;
void main() {
  float a = uShade * (1. - smoothstep(max(vPart - .45, 0.), 1., abs(vAcross)));
  colour = vec4(vec3(.09, .04, .42) * a, a);
}`

const spriteVertex = `${common}
layout(location = 0) in vec2 aCorner;
uniform vec3 uAt; uniform vec2 uSize; uniform vec2 uCell;
out vec2 vAt; out vec2 vPicture;
void main() {
  vAt = aCorner;
  vPicture = (uCell + aCorner * .5 + .5) / vec2(4., 3.);
  gl_Position = project(uAt + vec3(aCorner * uSize * .5, 0.));
}`

const spriteFragment = `#version 300 es
precision highp float;
uniform sampler2D uPictures; uniform float uOpacity; uniform bool uIsShadow;
in vec2 vAt; in vec2 vPicture;
out vec4 colour;
void main() {
  if (uIsShadow) {
    float a = uOpacity * pow(max(1. - dot(vAt, vAt), 0.), 1.6);
    colour = vec4(vec3(.03, .01, .22) * a, a);
  } else {
    colour = texture(uPictures, vPicture) * uOpacity;
  }
}`

/** The outline of the band cut through: a flat face, a round edge, the back, a round edge. */
function outline() {
  const ring: number[][] = []
  for (let i = 0; i <= 6; i++) ring.push([i / 3 - 1, 0, 1])
  for (let i = 1; i < 6; i++)
    ring.push([1, Math.sin((i / 6) * Math.PI), Math.cos((i / 6) * Math.PI)])
  ring.push([1, 0, -1], [-1, 0, -1])
  for (let i = 1; i < 6; i++)
    ring.push([-1, -Math.sin((i / 6) * Math.PI), -Math.cos((i / 6) * Math.PI)])
  return ring
}

const SLICES = (POINTS - 3) * 4

/** A sheet of `across` by SLICES corners. `closed` joins the last corner to the first. */
function sheet(sections: number[][], closed: boolean) {
  const corners: number[] = []
  const faces: number[] = []
  const count = sections.length
  for (let s = 0; s <= SLICES; s++)
    for (const part of sections) corners.push(1 + (s / SLICES) * (POINTS - 3), ...part)
  for (let s = 0; s < SLICES; s++) {
    for (let i = 0; i < (closed ? count : count - 1); i++) {
      const a = s * count + i
      const b = s * count + ((i + 1) % count)
      faces.push(a, b, a + count, b, b + count, a + count)
    }
  }
  return { corners: new Float32Array(corners), faces: new Uint16Array(faces) }
}

type Program = { program: WebGLProgram; at: (name: string) => WebGLUniformLocation | null }
type Mesh = { array: WebGLVertexArrayObject; count: number }

/** The shared surface. It keeps its programs and pictures for as long as the page is open. */
class Painter {
  private band!: Program
  private shade!: Program
  private sprite!: Program
  private bandMesh!: Mesh
  private shadeMesh!: Mesh
  private corner!: WebGLVertexArrayObject
  private line!: WebGLTexture
  private pictures!: WebGLTexture
  private image: ImageBitmap | undefined
  private data = new Float32Array(POINTS * 8)
  /** The graphics card has read the programs, so the band can be drawn. */
  isReady = false
  /** The pictures of the services are here too. */
  hasPictures = false
  /** Done when both are true. */
  whole: Promise<unknown>

  constructor(
    readonly canvas: HTMLCanvasElement,
    private gl: WebGL2RenderingContext
  ) {
    this.whole = Promise.all([this.build(), this.load()])
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault()
      this.isReady = this.hasPictures = false
    })
    canvas.addEventListener('webglcontextrestored', () => {
      void this.build()
      this.upload()
    })
  }

  private async build() {
    const { gl } = this
    // Asked for before the programs are made, so that the browser can say when they are ready without waiting for them.
    const parallel = gl.getExtension('KHR_parallel_shader_compile') as {
      COMPLETION_STATUS_KHR: number
    } | null
    this.band = this.link(bandVertex, bandFragment)
    this.shade = this.link(shadeVertex, shadeFragment)
    this.sprite = this.link(spriteVertex, spriteFragment)
    this.bandMesh = this.mesh(sheet(outline(), true), [1, 3])
    const across = Array.from({ length: 13 }, (_, i) => [i / 6 - 1])
    this.shadeMesh = this.mesh(sheet(across, false), [1, 1])
    this.corner = this.mesh(
      {
        corners: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
        faces: new Uint16Array([0, 1, 2, 1, 3, 2]),
      },
      [2]
    ).array
    this.line = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, this.line)
    for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, side, gl.NEAREST)
    this.pictures = gl.createTexture()
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.depthFunc(gl.LEQUAL)

    const programs = [this.band, this.shade, this.sprite].map(({ program }) => program)
    const isMade = (program: WebGLProgram) =>
      !parallel ||
      gl.isContextLost() ||
      Boolean(gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR))
    do await nextFrame()
    while (!programs.every(isMade))
    if (gl.isContextLost()) return
    for (const program of programs) {
      if (gl.getProgramParameter(program, gl.LINK_STATUS)) continue
      const problems = gl.getAttachedShaders(program)?.map((shader) => gl.getShaderInfoLog(shader))
      console.error('The band cannot be drawn:', problems?.join(' '))
    }
    this.isReady = true
  }

  private link(vertex: string, fragment: string): Program {
    const { gl } = this
    const program = gl.createProgram()
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    const known = new Map<string, WebGLUniformLocation | null>()
    return {
      program,
      at: (name) => {
        if (!known.has(name)) known.set(name, gl.getUniformLocation(program, name))
        return known.get(name) ?? null
      },
    }
  }

  /** `sizes` are the numbers each corner has for the first and the second input of the program. */
  private mesh(
    { corners, faces }: { corners: Float32Array; faces: Uint16Array },
    sizes: number[]
  ): Mesh {
    const { gl } = this
    const array = gl.createVertexArray()
    gl.bindVertexArray(array)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW)
    const stride = sizes.reduce((sum, size) => sum + size, 0) * 4
    let offset = 0
    for (const [at, size] of sizes.entries()) {
      gl.enableVertexAttribArray(at)
      gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride, offset)
      offset += size * 4
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, faces, gl.STATIC_DRAW)
    return { array, count: faces.length }
  }

  /** The pictures of all services, in one file. Without them the page still has its band. */
  private async load() {
    try {
      const blob = await (await fetch(pictures)).blob()
      this.image = await createImageBitmap(blob, { premultiplyAlpha: 'premultiply' })
      this.upload()
    } catch (problem) {
      console.warn('The pictures of the services did not load.', problem)
    }
  }

  private upload() {
    const { gl, image } = this
    if (!image || gl.isContextLost()) return
    gl.bindTexture(gl.TEXTURE_2D, this.pictures)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    this.hasPictures = true
  }

  get sharpness() {
    return sharpest()
  }

  /** Draws in the top left part of the surface and copies it to `paper`. */
  draw(
    paper: CanvasRenderingContext2D,
    width: number,
    height: number,
    line: Line,
    time: number,
    drop: Drop,
    sprites: Sprite[]
  ) {
    const { width: across, height: down } = paper.canvas
    this.render(width, height, across, down, line, time, drop, sprites)
    paper.globalCompositeOperation = 'copy'
    paper.drawImage(this.canvas, 0, 0, across, down, 0, 0, across, down)
  }

  private render(
    width: number,
    height: number,
    across: number,
    down: number,
    line: Line,
    time: number,
    drop: Drop,
    sprites: Sprite[]
  ) {
    const { gl, canvas } = this
    if (canvas.width < across) canvas.width = across
    if (canvas.height < down) canvas.height = down
    gl.viewport(0, canvas.height - down, across, down)
    gl.clearColor(0, 0, 0, 0)
    gl.depthMask(true)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.DEPTH_TEST)

    this.data.set(line.place)
    this.data.set(line.look, POINTS * 4)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.line)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, POINTS, 2, 0, gl.RGBA, gl.FLOAT, this.data)

    gl.useProgram(this.band.program)
    gl.uniform2f(this.band.at('uPage'), width, height)
    gl.uniform1f(this.band.at('uTime'), time)
    gl.uniform1f(this.band.at('uGlint'), drop.glint ?? 1)
    gl.bindVertexArray(this.bandMesh.array)
    gl.drawElements(gl.TRIANGLES, this.bandMesh.count, gl.UNSIGNED_SHORT, 0)

    gl.depthMask(false)
    gl.useProgram(this.shade.program)
    gl.uniform2f(this.shade.at('uPage'), width, height)
    gl.uniform3f(this.shade.at('uDrop'), drop.x, drop.y, -14)
    gl.uniform1f(this.shade.at('uSoft'), drop.soft)
    gl.uniform1f(this.shade.at('uShade'), drop.shade)
    gl.bindVertexArray(this.shadeMesh.array)
    gl.drawElements(gl.TRIANGLES, this.shadeMesh.count, gl.UNSIGNED_SHORT, 0)

    if (!this.hasPictures || sprites.length === 0) return
    gl.useProgram(this.sprite.program)
    gl.uniform2f(this.sprite.at('uPage'), width, height)
    gl.bindTexture(gl.TEXTURE_2D, this.pictures)
    gl.bindVertexArray(this.corner)
    for (const s of sprites) {
      if (s.opacity <= 0.01 || s.size <= 1) continue
      gl.uniform1i(this.sprite.at('uIsShadow'), 1)
      gl.uniform1f(this.sprite.at('uOpacity'), s.shadow.opacity * s.opacity)
      gl.uniform3f(this.sprite.at('uAt'), s.shadow.x, s.shadow.y, s.z - 4)
      gl.uniform2f(this.sprite.at('uSize'), s.shadow.width, s.shadow.height)
      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0)
      gl.uniform1i(this.sprite.at('uIsShadow'), 0)
      gl.uniform1f(this.sprite.at('uOpacity'), s.opacity)
      gl.uniform3f(this.sprite.at('uAt'), s.x, s.y, s.z)
      gl.uniform2f(this.sprite.at('uSize'), s.size * s.facing, s.size)
      gl.uniform2f(this.sprite.at('uCell'), s.cell % 4, Math.floor(s.cell / 4))
      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0)
    }
  }
}

let shared: Painter | PlainPainter | undefined

function painter() {
  if (shared === undefined) {
    const canvas = document.createElement('canvas')
    // As large as the screen from the start: a later change of size makes the page wait for the graphics card.
    canvas.width = Math.ceil(window.innerWidth * sharpest())
    canvas.height = Math.ceil(window.innerHeight * sharpest())
    // Null when WebGL would run without a graphics card: that is slower than drawing the band plainly.
    const gl = canvas.getContext('webgl2', {
      antialias: true,
      failIfMajorPerformanceCaveat: true,
      powerPreference: 'high-performance',
    })
    shared = gl ? new Painter(canvas, gl) : new PlainPainter(VIEW, pictures)
  }
  return shared
}

/** One canvas of the page that shows the band. */
export class Ribbon {
  private paper: CanvasRenderingContext2D | null
  private width = 0
  private height = 0

  constructor(private canvas: HTMLCanvasElement) {
    this.paper = canvas.getContext('2d')
  }

  get isReady() {
    return painter().isReady
  }
  get hasPictures() {
    return painter().hasPictures
  }

  resize(width: number, height: number) {
    this.width = width
    this.height = height
  }

  draw(line: Line, time: number, drop: Drop, sprites: Sprite[] = []) {
    const { paper, canvas, width, height } = this
    if (!paper || !width || !height || !this.isReady) return
    // Looked at every time: the dots for each pixel also change alone, with the zoom or another screen.
    const { sharpness } = painter()
    const across = Math.round(width * sharpness)
    const down = Math.round(height * sharpness)
    if (canvas.width !== across) canvas.width = across
    if (canvas.height !== down) canvas.height = down
    painter().draw(paper, width, height, line, time, drop, sprites)
  }
}

/** For the page without motion: draws once all is ready, and again when the window changes. */
export function keepDrawn(root: HTMLElement, draw: () => void) {
  let isOver = false
  // While its window changes, a page can be 0 wide for a moment. The next change of size draws it then.
  const redraw = () => {
    if (!isOver && root.clientWidth) draw()
  }
  redraw()
  void painter().whole.then(redraw)
  window.addEventListener('resize', redraw)
  return () => {
    isOver = true
    window.removeEventListener('resize', redraw)
  }
}
