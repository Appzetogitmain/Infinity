// What each category picture shows. Runs in the page that art.mjs opens.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

const SIZE = 320
const RENDER = 960
/** How much of the circle the object fills. */
const FILL = 0.86
const { PI, sin, cos } = Math

const paint = (color, { rough = 0.42, metal = 0, coat = 0.35 } = {}) =>
  new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: metal, clearcoat: coat, clearcoatRoughness: 0.3, side: THREE.DoubleSide })
const steel = (color = '#c3ccd6') => paint(color, { rough: 0.24, metal: 0.85, coat: 0 })
const matt = (color) => paint(color, { rough: 0.85, coat: 0 })
const asPaint = (look) => (typeof look === 'string' ? paint(look) : look)

const mesh = (geometry, look, [x, y, z] = [0, 0, 0], [a, b, c] = [0, 0, 0]) => {
  const made = new THREE.Mesh(geometry, asPaint(look))
  made.position.set(x, y, z)
  made.rotation.set(a, b, c)
  made.castShadow = made.receiveShadow = true
  return made
}
const group = (parts, [x, y, z] = [0, 0, 0], [a, b, c] = [0, 0, 0], scale = 1) => {
  const made = new THREE.Group()
  made.add(...parts)
  made.position.set(x, y, z)
  made.rotation.set(a, b, c)
  made.scale.setScalar(scale)
  return made
}
const box = (w, h, d, look, at, turn, round = 0.05) => mesh(new RoundedBoxGeometry(w, h, d, 5, Math.min(round, w / 2.01, h / 2.01, d / 2.01)), look, at, turn)
const rod = (top, bottom, h, look, at, turn, sides = 64) => mesh(new THREE.CylinderGeometry(top, bottom, h, sides), look, at, turn)
const ball = (r, look, at) => mesh(new THREE.SphereGeometry(r, 48, 32), look, at)
const ring = (r, thick, look, at, turn, arc = PI * 2) => mesh(new THREE.TorusGeometry(r, thick, 24, 80, arc), look, at, turn)
const pill = (r, length, look, at, turn) => mesh(new THREE.CapsuleGeometry(r, length, 16, 40), look, at, turn)
/** A round body from points [radius, height], made smooth. */
const spun = (points, look, at, turn) => {
  const curve = new THREE.CatmullRomCurve3(points.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal')
  return mesh(new THREE.LatheGeometry(curve.getPoints(90).map((p) => new THREE.Vector2(Math.max(p.x, 0), p.y)), 80), look, at, turn)
}
const cut = (shape, depth, look, at, turn, bevel = 0.03) =>
  mesh(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 5, curveSegments: 40 }), look, at, turn)
const wire = (points, r, look) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 80, r, 20), look)
const circlePath = (r, Kind = THREE.Path) => { const path = new Kind(); path.absarc(0, 0, r, 0, PI * 2, true); return path }

const pipe = (r, length, look, at) => {
  const shape = circlePath(r, THREE.Shape)
  shape.holes.push(circlePath(r * 0.7))
  return cut(shape, length, look, at, [0, 0, 0], 0.02)
}
const carton = (w, h, d, at, turn, color = '#d9a066') => group([
  box(w, h, d, matt(color), [0, h / 2, 0], undefined, 0.03),
  box(w * 0.2, 0.012, d * 1.004, matt('#f1d7a8'), [0, h, 0], undefined, 0.005),
  box(w * 0.2, h * 0.3, 0.012, matt('#f1d7a8'), [0, h * 0.85, d / 2 + 0.002], undefined, 0.005),
], at, turn)
const sack = (color, band) => group([
  spun([[0, 0], [0.55, 0.01], [0.74, 0.12], [0.8, 0.45], [0.74, 0.9], [0.66, 1.16], [0.7, 1.24]], matt(color)),
  ring(0.7, 0.085, matt(color), [0, 1.25, 0], [PI / 2, 0, 0]),
  spun([[0.8, 0.36], [0.815, 0.48], [0.8, 0.68], [0.785, 0.78]], matt(band)),
])
const gear = (r, teeth, depth, look, hole) => {
  const shape = new THREE.Shape()
  const step = (PI * 2) / teeth
  for (let i = 0; i < teeth; i++) {
    for (const [part, far] of [[0, 0.8], [0.2, 0.8], [0.3, 1], [0.7, 1], [0.8, 0.8]]) {
      const angle = (i + part) * step
      shape[i || part ? 'lineTo' : 'moveTo'](cos(angle) * r * far, sin(angle) * r * far)
    }
  }
  shape.closePath()
  shape.holes.push(circlePath(hole))
  return cut(shape, depth, look, [0, 0, 0], [0, 0, 0], 0.04)
}
const hexagon = (r, Kind = THREE.Shape) => { const shape = new Kind(); for (let i = 0; i < 6; i++) shape[i ? 'lineTo' : 'moveTo'](cos(i * PI / 3) * r, sin(i * PI / 3) * r); shape.closePath(); return shape }
const leaf = (length, width, color, at, turn) => {
  const made = mesh(new THREE.PlaneGeometry(1, 1, 24, 40), paint(color, { rough: 0.35 }), at, turn)
  const points = made.geometry.attributes.position
  for (let i = 0; i < points.count; i++) {
    const along = points.getY(i) + 0.5
    const side = points.getX(i) * 2
    const half = width * 0.78 * sin(PI * along ** 0.8) ** 0.75
    points.setXYZ(i, side * half, along * length, 0.22 * length * Math.abs(side) * sin(PI * along) - 0.35 * along ** 2 * length)
  }
  made.geometry.computeVertexNormals()
  return made
}
const heap = (count, spread, top, make) => Array.from({ length: count }, (_, i) => {
  const angle = i * 2.39996
  const far = spread * Math.sqrt((i + 0.5) / count)
  return make([cos(angle) * far, top - 0.42 * far * far, sin(angle) * far], angle)
})

/** name of the file: [light colour, darker colour, what is in it, turn of the whole] */
const scenes = {
  'raw-materials': ['#eef4fb', '#c9dbee', () => {
    const at = [[-0.62, 0.3], [0, 0.3], [0.62, 0.3], [-0.31, 0.84], [0.31, 0.84], [0, 1.38]]
    return at.map(([x, y], i) => pipe(0.29, 1.9, i === 3 || i === 2 ? steel('#e08a4f') : steel(), [x, y, -0.95]))
  }, 0.5],
  wholesale: ['#fff3e0', '#fbd9a5', () => [
    ...[-0.6, 0, 0.6].map((z) => box(1.9, 0.1, 0.34, matt('#b9854f'), [0, 0.3, z])),
    ...[-0.8, 0, 0.8].map((x) => box(0.18, 0.24, 1.5, matt('#a06f3e'), [x, 0.12, 0])),
    carton(0.88, 0.72, 1.25, [-0.46, 0.36, 0]), carton(0.88, 0.72, 1.25, [0.46, 0.36, 0], undefined, '#e0ab72'),
    carton(0.95, 0.68, 0.95, [-0.1, 1.09, 0], [0, 0.18, 0], '#e6b67f'),
  ], -0.55],
  'bulk-grocery': ['#fdf6dc', '#f3dc93', () => [
    group([sack('#d8b98a', '#0b8a75'), spun([[0.68, 1.2], [0.5, 1.36], [0.22, 1.47], [0, 1.5]], matt('#f7ecd0')),
      ...heap(90, 0.6, 1.52, (at, angle) => pill(0.03, 0.07, '#fffaf0', at, [PI / 2, 0, angle * 3]))], [-0.35, 0, 0]),
    group([spun([[0, 0], [0.32, 0.01], [0.36, 0.1], [0.36, 0.75], [0.3, 0.95], [0.13, 1.12], [0.12, 1.26]], paint('#f2b21d', { rough: 0.15, coat: 1 })),
      rod(0.15, 0.15, 0.16, '#d8452e', [0, 1.33, 0]), rod(0.366, 0.366, 0.36, '#fff8e7', [0, 0.45, 0])], [0.72, 0, 0.5]),
  ], 0],
  'industrial-supplies': ['#eaf1f8', '#bfd0e3', () => [
    group([gear(0.95, 12, 0.3, paint('#2f6fb5', { metal: 0.35, rough: 0.3 }), 0.34), ring(0.52, 0.05, '#8fc0ef', [0, 0, 0.34])], [-0.3, 1, -0.2], [0, 0.1, 0.1]),
    group([gear(0.55, 9, 0.28, steel('#f0a63a'), 0.2)], [0.86, 0.56, 0.25], [0, 0.1, 0.2]),
    group([cut(hexagon(0.26), 0.2, steel(), [0, 0, 0], [-PI / 2, 0, 0]), rod(0.13, 0.13, 0.62, steel('#aeb9c5'), [0, 0.5, 0]),
      ...[0, 1, 2, 3, 4].map((i) => ring(0.13, 0.022, steel(), [0, 0.4 + i * 0.09, 0], [PI / 2, 0.08, 0]))], [-0.5, 0.04, 0.85]),
  ], 0],
  'office-supplies': ['#f1edff', '#d3c8f8', () => [
    box(1.5, 0.2, 1.1, '#5b57d6', [0, 0.1, 0], [0, 0.12, 0]), box(1.44, 0.13, 1.06, '#ffffff', [0.05, 0.1, 0.045], [0, 0.12, 0], 0.01),
    box(1.35, 0.18, 1, '#f2697f', [0, 0.3, 0], [0, -0.1, 0]),
    group([
      spun([[0, 0.02], [0.36, 0.02], [0.38, 0.06], [0.42, 0.8], [0.39, 0.82], [0.35, 0.1]], '#12a08a'),
      ...[['#ffc93c', -0.16, 0.1, 0.22], ['#ff7a59', 0.14, 0.12, -0.2], ['#3f8efc', 0, -0.14, 0.02]].map(([color, x, z, lean]) => group([
        rod(0.075, 0.075, 1.05, color, [0, 0.55, 0], undefined, 6), rod(0.022, 0.075, 0.18, matt('#f3d3a4'), [0, 1.165, 0], undefined, 6), rod(0, 0.024, 0.06, matt('#333a48'), [0, 1.28, 0])], [x, 0.12, z], [0, 0, lean])),
    ], [0, 0.39, 0]),
  ], 0.3],
  'construction-materials': ['#fff0e8', '#f7cbb4', () => {
    const brick = (x, y, z) => box(0.86, 0.36, 0.5, matt('#c9583c'), [x, y, z], undefined, 0.04)
    return [
      ...[-0.27, 0.27].flatMap((z) => [brick(-0.45, 0.18, z), brick(0.45, 0.18, z), brick(-0.45, 0.94, z), brick(0.45, 0.94, z)]),
      ...[-0.27, 0.27].map((z) => brick(0, 0.56, z)), ...[-0.68, 0.68].flatMap((x) => [-0.27, 0.27].map((z) => box(0.42, 0.36, 0.5, matt('#b94c33'), [x, 0.56, z], undefined, 0.04))),
      group([
        spun([[0.7, 0], [0.68, 0.22], [0.52, 0.5], [0.25, 0.65], [0, 0.68]], '#ffc21a'),
        mesh(new THREE.CylinderGeometry(0.86, 0.9, 0.07, 80), '#ffb400', [0, 0, 0.08]),
        ...[-0.2, 0, 0.2].map((x) => ring(0.67 - Math.abs(x) * 0.3, 0.055, '#ffd252', [x, 0.02, 0], [0, PI / 2, 0], PI)),
      ], [0, 1.16, 0], [0, 0.3, 0]),
    ]
  }, 0.5],
  'packaging-materials': ['#e6f7f3', '#b3e2d6', () => {
    const card = matt('#dca568')
    const inside = matt('#b98048')
    const flap = (w, d, at, turn) => box(w, 0.035, d, card, at, turn, 0.01)
    return [
      box(1.4, 0.04, 1.2, inside, [0, 0.02, 0]), box(1.4, 0.95, 0.04, card, [0, 0.475, 0.6]), box(1.4, 0.95, 0.04, inside, [0, 0.475, -0.6]),
      box(0.04, 0.95, 1.2, card, [0.7, 0.475, 0]), box(0.04, 0.95, 1.2, card, [-0.7, 0.475, 0]),
      flap(1.4, 0.5, [0, 0.85, 0.83], [0.45, 0, 0]), flap(1.4, 0.5, [0, 1.14, -0.76], [1.0, 0, 0]),
      flap(0.5, 1.2, [0.92, 1.05, 0], [0, 0, 0.45]), flap(0.5, 1.2, [-0.92, 1.05, 0], [0, 0, -0.45]),
      ...heap(26, 0.52, 1.02, (at) => ball(0.13, '#ffffff', at)),
      group([pipe(0.42, 0.26, paint('#19a58d', { rough: 0.2, coat: 1 }), [0, 0, 0]), pipe(0.3, 0.29, matt('#e9c793'), [0, 0, -0.015])], [0.75, 0.44, 1.05], [0, 0.35, 0]),
    ]
  }, 0.35],
  'restaurant-supplies': ['#ffecec', '#f9bfbf', () => [
    spun([[0, 0], [0.78, 0.01], [0.86, 0.1], [0.87, 0.5], [0.87, 0.9]], paint('#e2413f', { rough: 0.2, coat: 1 })),
    ring(0.87, 0.045, steel(), [0, 0.92, 0], [PI / 2, 0, 0]),
    spun([[0.86, 0.93], [0.7, 1.06], [0.35, 1.18], [0, 1.21]], paint('#ef5a55', { rough: 0.2, coat: 1 })),
    rod(0.07, 0.07, 0.12, steel(), [0, 1.26, 0]), ball(0.14, '#2c3444', [0, 1.4, 0]),
    ...[-1, 1].map((side) => wire([[side * 0.84, 0.72, -0.24], [side * 1.12, 0.75, -0.2], [side * 1.18, 0.75, 0], [side * 1.12, 0.75, 0.2], [side * 0.84, 0.72, 0.24]], 0.065, '#2c3444')),
    ...[-0.3, 0, 0.3].map((x) => ring(0.055, 0.02, '#ffd9d6', [x, 0.5, 0.86])),
  ], 0.15],
  'hotel-supplies': ['#e9f3ff', '#b9d5f5', () => [
    ...[['#ffffff', 0.15], ['#7fb8ee', 0.45], ['#ffffff', 0.75]].map(([color, y], i) => group([
      box(1.75, 0.27, 1.15, matt(color), [0, y, 0], [0, i % 2 ? 0.05 : -0.03, 0], 0.13), box(1.5, 0.02, 0.03, matt(i % 2 ? '#e8f3fd' : '#9cc6ee'), [0, y, 0.575])])),
    group([
      rod(0.62, 0.66, 0.1, '#3a4256', [0, 0.05, 0]), spun([[0.55, 0.12], [0.54, 0.24], [0.42, 0.44], [0.2, 0.55], [0, 0.57]], paint('#f4b72f', { metal: 0.55, rough: 0.18, coat: 1 })),
      ring(0.55, 0.035, steel('#f7cc62'), [0, 0.13, 0], [PI / 2, 0, 0]), rod(0.05, 0.05, 0.14, steel(), [0, 0.62, 0]), ball(0.1, steel('#f7cc62'), [0, 0.71, 0]),
    ], [0, 0.89, 0]),
  ], 0.4],
  'medical-supplies': ['#e4f8f2', '#aee4d3', () => [
    box(1.75, 1.2, 0.65, '#ffffff', [0, 0.6, 0], undefined, 0.17), box(1.77, 0.05, 0.67, '#c4d3dc', [0, 0.86, 0]),
    box(0.66, 0.22, 0.05, '#e5383b', [0, 0.5, 0.335]), box(0.22, 0.66, 0.05, '#e5383b', [0, 0.5, 0.335]),
    wire([[-0.34, 1.16, 0], [-0.32, 1.42, 0], [0, 1.46, 0], [0.32, 1.42, 0], [0.34, 1.16, 0]], 0.065, '#3b4a5c'),
    group([rod(0.27, 0.27, 0.56, paint('#f28c28', { rough: 0.15, coat: 1 }), [0, 0.28, 0]), rod(0.275, 0.275, 0.28, '#ffffff', [0, 0.27, 0]), rod(0.3, 0.3, 0.17, '#f7fafc', [0, 0.64, 0])], [0.72, 0, 0.72]),
    group([pill(0.1, 0.2, '#2d9cdb', [0, 0.1, 0], [0, 0, PI / 2]), mesh(new THREE.CapsuleGeometry(0.102, 0.08, 16, 40), '#ffffff', [0.06, 0.1, 0], [0, 0, PI / 2])], [-0.45, 0, 0.85], [0, 0.5, 0]),
  ], -0.2],
  'electronic-components': ['#e8f6ea', '#b5dfbc', () => [
    box(2.1, 0.12, 1.7, '#138a5e', [0, 0.06, 0], undefined, 0.05),
    ...[-0.62, -0.42, -0.22, 0.02, 0.22, 0.42].map((z) => box(0.42, 0.012, 0.045, steel('#f0c75a'), [0.72, 0.125, z])),
    box(0.95, 0.2, 0.95, '#262c38', [-0.12, 0.29, 0.05], undefined, 0.04), box(0.55, 0.03, 0.55, steel('#8d99a8'), [-0.12, 0.395, 0.05]),
    ...[-0.34, -0.17, 0, 0.17, 0.34].flatMap((p) => [-1, 1].flatMap((side) => [
      box(0.18, 0.05, 0.075, steel('#dfe5ea'), [-0.12 + side * 0.53, 0.18, 0.05 + p]), box(0.075, 0.05, 0.18, steel('#dfe5ea'), [-0.12 + p, 0.18, 0.05 + side * 0.53])])),
    ...[[0.78, -0.62], [0.42, -0.66]].map(([x, z]) => group([rod(0.15, 0.15, 0.5, '#2f6fd0', [0, 0.25, 0]), rod(0.13, 0.13, 0.02, steel(), [0, 0.505, 0])], [x, 0.12, z])),
    group([rod(0.13, 0.13, 0.2, paint('#ef3b3b', { rough: 0.1, coat: 1 }), [0, 0.12, 0]), ball(0.13, paint('#ef3b3b', { rough: 0.1, coat: 1 }), [0, 0.22, 0])], [-0.82, 0.12, -0.6]),
    ...[-0.3, 0.05, 0.4].map((x) => box(0.2, 0.09, 0.11, '#e9b15c', [x, 0.16, 0.73], undefined, 0.02)),
  ], 0.6],
  'agricultural-supplies': ['#f0f8dc', '#cbe59a', () => [
    spun([[0, 0], [0.5, 0.01], [0.54, 0.05], [0.72, 0.72]], matt('#cf6f43')), ring(0.72, 0.09, matt('#dd8054'), [0, 0.76, 0], [PI / 2, 0, 0]),
    spun([[0.7, 0.72], [0.45, 0.82], [0, 0.87]], matt('#5b3a29')),
    wire([[0, 0.8, 0], [0.03, 1.1, 0], [0, 1.45, 0]], 0.055, '#5fae3a'),
    leaf(0.95, 0.42, '#58b947', [0.02, 1.35, 0], [0.1, 0.25, -1.05]), leaf(0.95, 0.42, '#6ccb52', [-0.02, 1.35, 0], [0.1, -0.25, 1.05]),
    leaf(0.6, 0.27, '#86dc62', [0, 1.4, 0], [0.15, 0, 0.1]),
  ], 0.1],
}

const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
renderer.setSize(RENDER, RENDER)
renderer.setClearColor(0, 0)
renderer.toneMapping = THREE.NeutralToneMapping
renderer.toneMappingExposure = 1.05
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
const room = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture

/** Zooms in until the object fills the circle that the app cuts out of the picture. */
function fill(camera, object) {
  object.updateMatrixWorld(true)
  camera.updateMatrixWorld()
  const seen = []
  const low = new THREE.Vector2(9, 9)
  const high = new THREE.Vector2(-9, -9)
  object.traverse(({ geometry, matrixWorld }) => {
    const points = geometry?.attributes.position
    for (let i = 0; i < (points?.count ?? 0); i++) {
      const { x, y } = new THREE.Vector3().fromBufferAttribute(points, i).applyMatrix4(matrixWorld).project(camera)
      const point = new THREE.Vector2(x, y)
      seen.push(point)
      low.min(point)
      high.max(point)
    }
  })
  const middle = low.add(high).multiplyScalar(0.5)
  const reach = seen.reduce((most, point) => Math.max(most, point.distanceTo(middle)), 0)
  const size = (RENDER * reach) / FILL
  camera.setViewOffset(RENDER, RENDER, ((middle.x + 1) * RENDER - size) / 2, ((1 - middle.y) * RENDER - size) / 2, size, size)
}

function draw([light, dark, make, turn]) {
  const scene = new THREE.Scene()
  scene.environment = room
  scene.environmentIntensity = 0.62
  const all = group(make(), undefined, [0, turn, 0])
  scene.add(all)
  const { center, radius } = new THREE.Box3().setFromObject(all).getBoundingSphere(new THREE.Sphere())

  const sun = new THREE.DirectionalLight('#fff6ea', 2.3)
  sun.position.set(center.x - 2.6, center.y + 5, center.z + 3.4)
  sun.target.position.copy(center)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.radius = 7
  sun.shadow.normalBias = 0.02
  Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 })
  scene.add(sun, sun.target)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.2 }))
  floor.rotation.x = -PI / 2
  floor.receiveShadow = true
  scene.add(floor)

  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 60)
  const far = (radius * 1.02) / sin((12 * PI) / 180)
  camera.position.copy(center).add(new THREE.Vector3(0, 0.42, 1).normalize().multiplyScalar(far))
  camera.lookAt(center)
  fill(camera, all)
  renderer.render(scene, camera)

  const canvas = Object.assign(document.createElement('canvas'), { height: SIZE, width: SIZE })
  const pen = canvas.getContext('2d')
  const back = pen.createLinearGradient(0, 0, SIZE, SIZE)
  back.addColorStop(0, light)
  back.addColorStop(1, dark)
  pen.fillStyle = back
  pen.fillRect(0, 0, SIZE, SIZE)
  pen.imageSmoothingQuality = 'high'
  pen.drawImage(renderer.domElement, 0, 0, SIZE, SIZE)
  return new Promise((done) => canvas.toBlob(done, 'image/webp', 0.9))
}

const only = new URLSearchParams(location.search).get('only') ?? ''
for (const [name, scene] of Object.entries(scenes)) {
  if (name.startsWith(only)) await fetch(`/${name}`, { body: await draw(scene), method: 'POST' })
}
await fetch('/done', { method: 'POST' })
