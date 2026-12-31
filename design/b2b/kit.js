// Shapes, materials, light and camera of the B2B pictures. Runs in the page that art.mjs opens.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export { THREE }
export const { PI, sin, cos } = Math

export const paint = (color, { rough = 0.42, metal = 0, coat = 0.35 } = {}) =>
  new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: metal, clearcoat: coat, clearcoatRoughness: 0.3, side: THREE.DoubleSide })
export const steel = (color = '#c3ccd6') => paint(color, { rough: 0.24, metal: 0.85, coat: 0 })
export const matt = (color) => paint(color, { rough: 0.85, coat: 0 })
export const asPaint = (look) => (typeof look === 'string' ? paint(look) : look)

export const mesh = (geometry, look, [x, y, z] = [0, 0, 0], [a, b, c] = [0, 0, 0]) => {
  const made = new THREE.Mesh(geometry, asPaint(look))
  made.position.set(x, y, z)
  made.rotation.set(a, b, c)
  made.castShadow = made.receiveShadow = true
  return made
}
export const group = (parts, [x, y, z] = [0, 0, 0], [a, b, c] = [0, 0, 0], scale = 1) => {
  const made = new THREE.Group()
  made.add(...parts)
  made.position.set(x, y, z)
  made.rotation.set(a, b, c)
  made.scale.setScalar(scale)
  return made
}
export const box = (w, h, d, look, at, turn, round = 0.05) => mesh(new RoundedBoxGeometry(w, h, d, 5, Math.min(round, w / 2.01, h / 2.01, d / 2.01)), look, at, turn)
export const rod = (top, bottom, h, look, at, turn, sides = 64) => mesh(new THREE.CylinderGeometry(top, bottom, h, sides), look, at, turn)
export const ball = (r, look, at) => mesh(new THREE.SphereGeometry(r, 48, 32), look, at)
export const ring = (r, thick, look, at, turn, arc = PI * 2) => mesh(new THREE.TorusGeometry(r, thick, 24, 80, arc), look, at, turn)
export const pill = (r, length, look, at, turn) => mesh(new THREE.CapsuleGeometry(r, length, 16, 40), look, at, turn)
/** A round body from points [radius, height], made smooth. */
export const spun = (points, look, at, turn) => {
  const curve = new THREE.CatmullRomCurve3(points.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal')
  return mesh(new THREE.LatheGeometry(curve.getPoints(90).map((p) => new THREE.Vector2(Math.max(p.x, 0), p.y)), 80), look, at, turn)
}
export const cut = (shape, depth, look, at, turn, bevel = 0.03) =>
  mesh(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 5, curveSegments: 40 }), look, at, turn)
export const wire = (points, r, look) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 80, r, 20), look)
export const circlePath = (r, Kind = THREE.Path) => { const path = new Kind(); path.absarc(0, 0, r, 0, PI * 2, true); return path }

export const pipe = (r, length, look, at) => {
  const shape = circlePath(r, THREE.Shape)
  shape.holes.push(circlePath(r * 0.7))
  return cut(shape, length, look, at, [0, 0, 0], 0.02)
}
export const carton = (w, h, d, at, turn, color = '#d9a066') => group([
  box(w, h, d, matt(color), [0, h / 2, 0], undefined, 0.03),
  box(w * 0.2, 0.012, d * 1.004, matt('#f1d7a8'), [0, h, 0], undefined, 0.005),
  box(w * 0.2, h * 0.3, 0.012, matt('#f1d7a8'), [0, h * 0.85, d / 2 + 0.002], undefined, 0.005),
], at, turn)
export const sack = (color, band) => group([
  spun([[0, 0], [0.55, 0.01], [0.74, 0.12], [0.8, 0.45], [0.74, 0.9], [0.66, 1.16], [0.7, 1.24]], matt(color)),
  ring(0.7, 0.085, matt(color), [0, 1.25, 0], [PI / 2, 0, 0]),
  spun([[0.8, 0.36], [0.815, 0.48], [0.8, 0.68], [0.785, 0.78]], matt(band)),
])
export const gear = (r, teeth, depth, look, hole) => {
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
export const hexagon = (r, Kind = THREE.Shape) => { const shape = new Kind(); for (let i = 0; i < 6; i++) shape[i ? 'lineTo' : 'moveTo'](cos(i * PI / 3) * r, sin(i * PI / 3) * r); shape.closePath(); return shape }
export const leaf = (length, width, color, at, turn) => {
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
export const heap = (count, spread, top, make) => Array.from({ length: count }, (_, i) => {
  const angle = i * 2.39996
  const far = spread * Math.sqrt((i + 0.5) / count)
  return make([cos(angle) * far, top - 0.42 * far * far, sin(angle) * far], angle)
})

/**
 * Draws every scene and sends it to art.mjs. `size` is the picture in pixels; `reach` says how much of the circle the
 * object fills.
 */
export async function drawAll(scenes, { size: SIZE = 320, render: RENDER = 960, reach: FILL = 0.86, shade = 0.2 } = {}) {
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
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: shade }))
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
}
