// What the picture of each sample product shows. Runs in the page that art.mjs opens. No brand of others is used.
import { ball, box, cos, cut, drawAll, group, heap, matt, mesh, paint, PI, pill, ring, rod, sin, spun, steel, THREE, wire } from './kit.js'

/* ---------- Print: labels drawn on a canvas ---------- */

const print = (wide, high, draw) => {
  const canvas = Object.assign(document.createElement('canvas'), { height: high, width: wide })
  draw(canvas.getContext('2d'), wide, high)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 16
  return map
}
const printed = (map, { rough = 0.5, coat = 0.25 } = {}) => new THREE.MeshPhysicalMaterial({ map, roughness: rough, clearcoat: coat, clearcoatRoughness: 0.35, transparent: true })
const say = (pen, text, x, y, size, color, weight = 800, spacing = 0) => {
  pen.fillStyle = color
  pen.font = `${weight} ${size}px "Segoe UI"`
  pen.letterSpacing = `${spacing}px`
  pen.textAlign = 'center'
  pen.textBaseline = 'middle'
  pen.fillText(text, x + spacing / 2, y)
}
const fade = (pen, from, to, w, h, isAcross = false) => {
  const back = pen.createLinearGradient(0, 0, isAcross ? w : 0, isAcross ? 0 : h)
  back.addColorStop(0, from)
  back.addColorStop(1, to)
  pen.fillStyle = back
  pen.fillRect(0, 0, w, h)
}
const decal = (w, h, map, at, turn, look) => {
  const made = mesh(new THREE.PlaneGeometry(w, h), printed(map, look), at, turn)
  made.castShadow = false
  return made
}
/** A label around a round body. It faces the camera. */
const around = (r, h, map, at, arc = PI * 1.3) => mesh(new THREE.CylinderGeometry(r, r, h, 96, 1, true, -arc / 2, arc), printed(map), at)
const grain = (pen, x, y, size, color, lean) => { pen.save(); pen.translate(x, y); pen.rotate(lean); pen.fillStyle = color; pen.beginPath(); pen.ellipse(0, 0, size, size * 0.42, 0, 0, PI * 2); pen.fill(); pen.restore() }
const wheat = (pen, x, y, size, color) => {
  pen.strokeStyle = color
  pen.lineWidth = size * 0.05
  pen.beginPath(); pen.moveTo(x, y + size); pen.lineTo(x, y - size * 0.5); pen.stroke()
  for (let i = 0; i < 5; i++) for (const side of [-1, 1]) grain(pen, x + side * size * 0.17, y - size * 0.5 + i * size * 0.23, size * 0.17, color, side * -0.9)
  grain(pen, x, y - size * 0.72, size * 0.17, color, PI / 2)
}

/* ---------- Things that several pictures use ---------- */

/** A filled bag: thick in the middle, pressed flat at the seams, with the print on its front. */
const pouch = (w, h, d, color, map, at, turn) => {
  const geometry = new THREE.BoxGeometry(w, h, d, 60, 80, 20)
  const points = geometry.attributes.position
  for (let i = 0; i < points.count; i++) {
    const [x, y, z] = [points.getX(i), points.getY(i), points.getZ(i)]
    const up = y / h + 0.5
    const across = x / w
    const full = Math.min(1, 0.1 + 1.25 * sin(PI * Math.min(1, up * 0.93 + 0.05)) ** 0.55) * (1 - 0.72 * Math.abs(across * 2) ** 3.4)
    const fold = 0.016 * sin(across * 21 + up * 7) * (up > 0.7 ? (up - 0.7) * 5 : 0.15) + 0.012 * sin(up * 16 + across * 5)
    points.setXYZ(i, x * (1 - 0.05 * sin(PI * up)), y, z * full + Math.sign(z) * fold * full)
  }
  geometry.computeVertexNormals()
  const side = paint(color, { rough: 0.45, coat: 0.3 })
  const made = new THREE.Mesh(geometry, [side, side, side, side, printed(map, { rough: 0.42, coat: 0.35 }), side])
  made.castShadow = made.receiveShadow = true
  return group([made, box(w * 0.95, 0.09, 0.05, side, [0, h / 2 + 0.01, 0], undefined, 0.02)], [at[0], at[1] + h / 2, at[2]], turn)
}
const bagPrint = (dark, light, accent, small, big, weight, picture) => print(900, 1300, (pen, w, h) => {
  fade(pen, light, dark, w, h)
  pen.fillStyle = '#ffffff14'
  for (let i = -6; i < 14; i++) { pen.save(); pen.translate(i * 110, 0); pen.rotate(0.35); pen.fillRect(0, -300, 40, 2200); pen.restore() }
  pen.fillStyle = accent; pen.fillRect(0, 150, w, 10); pen.fillRect(0, 1130, w, 10)
  say(pen, small, w / 2, 235, 46, accent, 700, 10)
  pen.fillStyle = '#fffdf6'; pen.beginPath(); pen.ellipse(w / 2, 610, 330, 290, 0, 0, PI * 2); pen.fill()
  pen.strokeStyle = accent; pen.lineWidth = 12; pen.stroke()
  big.forEach((line, i) => say(pen, line, w / 2, 540 + i * 118 - (big.length - 1) * 30, 108, dark))
  picture(pen, w)
  pen.fillStyle = accent; pen.beginPath(); pen.roundRect(w / 2 - 170, 975, 340, 110, 55); pen.fill()
  say(pen, weight, w / 2, 1032, 66, dark)
})
const bowl = (color, at, scale = 1) => group([
  spun([[0, 0], [0.26, 0.01], [0.32, 0.05], [0.56, 0.3], [0.64, 0.5], [0.61, 0.51], [0.53, 0.33], [0.3, 0.1], [0, 0.08]], color)], at, undefined, scale)
const wood = () => paint('#a9713f', { rough: 0.5, coat: 0.5 })
/** A hollow roll of tape or film, standing on its side. */
const roll = (r, inner, h, look, core, at, turn) => {
  const tube = (out, hole, high, skin) => {
    const shape = new THREE.Shape(); shape.absarc(0, 0, out, 0, PI * 2, false)
    const gap = new THREE.Path(); gap.absarc(0, 0, hole, 0, PI * 2, true); shape.holes.push(gap)
    return cut(shape, high, skin, [0, 0, 0], [-PI / 2, 0, 0], 0.012)
  }
  return group([tube(r, inner + 0.035, h, look), group([tube(inner + 0.04, inner, h + 0.02, core)], [0, -0.01, 0])], at, turn)
}
const kraft = () => matt('#cf9a62')
const carton = (w, h, d, at, turn, marks) => group([
  box(w, h, d, kraft(), [0, h / 2, 0], undefined, 0.025),
  box(w * 0.997, 0.008, 0.016, matt('#96683a'), [0, h + 0.001, 0], undefined, 0.003),
  box(w * 1.004, 0.01, 0.2, paint('#e7c691', { rough: 0.2, coat: 0.9 }), [0, h + 0.004, 0], undefined, 0.004),
  ...[-1, 1].map((side) => box(0.01, h * 0.24, 0.2, paint('#e7c691', { rough: 0.2, coat: 0.9 }), [side * (w / 2 + 0.002), h * 0.885, 0], undefined, 0.004)),
  decal(w * 0.9, h * 0.8, marks, [0, h * 0.45, d / 2 + 0.004]),
], at, turn)
const cartonMarks = print(1000, 760, (pen) => {
  const ink = '#5b3a1cd9'
  say(pen, 'FRAGILE', 330, 610, 92, ink, 800, 8); say(pen, '5 PLY  ·  12 x 10 x 8 IN', 330, 690, 40, ink, 600, 3)
  pen.strokeStyle = pen.fillStyle = ink; pen.lineWidth = 14; pen.lineJoin = 'round'
  for (const x of [760, 880]) { pen.beginPath(); pen.moveTo(x, 700); pen.lineTo(x, 560); pen.stroke(); pen.beginPath(); pen.moveTo(x - 40, 570); pen.lineTo(x, 505); pen.lineTo(x + 40, 570); pen.fill() }
  pen.fillRect(700, 725, 240, 12)
})

const cup = (at, color = '#ffffff') => group([
  spun([[0, 0.02], [0.285, 0.02], [0.3, 0], [0.31, 0.02], [0.415, 0.92], [0.4, 0.92], [0.3, 0.08], [0, 0.08]], paint(color, { rough: 0.5, coat: 0.15 })),
  ring(0.412, 0.02, paint('#ffffff', { rough: 0.4 }), [0, 0.925, 0], [PI / 2, 0, 0]),
  mesh(new THREE.CylinderGeometry(0.404, 0.366, 0.42, 96, 1, true, -PI * 0.75, PI * 1.5), printed(print(1500, 420, (pen, w, h) => {
    fade(pen, '#b9794a', '#a3653a', w, h)
    pen.strokeStyle = '#ffffff20'; pen.lineWidth = 5; for (let x = 0; x < w; x += 22) { pen.beginPath(); pen.moveTo(x, 0); pen.lineTo(x, h); pen.stroke() }
    pen.strokeStyle = '#fff4e4'; pen.lineWidth = 13; pen.lineCap = 'round'
    pen.beginPath(); pen.moveTo(690, 200); pen.quadraticCurveTo(700, 300, 750, 300); pen.quadraticCurveTo(800, 300, 810, 200); pen.closePath(); pen.stroke()
    pen.beginPath(); pen.arc(822, 235, 26, -1.3, 1.4); pen.stroke()
    for (const x of [725, 775]) { pen.beginPath(); pen.moveTo(x, 165); pen.quadraticCurveTo(x + 22, 140, x, 115); pen.quadraticCurveTo(x - 20, 92, x, 72); pen.stroke() }
  }), { rough: 0.8, coat: 0 }), [0, 0.47, 0]),
], at)

const pen3d = (color, at, turn) => group([
  rod(0.055, 0.055, 1.25, paint(color, { rough: 0.15, coat: 1 }), [0, 0, 0]), rod(0.056, 0.02, 0.2, steel(), [0, -0.72, 0]), rod(0.018, 0.006, 0.05, steel('#9aa5b1'), [0, -0.84, 0]),
  rod(0.062, 0.062, 0.5, paint(color, { rough: 0.2, coat: 1 }), [0, 0.42, 0]), rod(0.045, 0.062, 0.05, paint(color, { rough: 0.2, coat: 1 }), [0, 0.69, 0]), box(0.03, 0.42, 0.02, steel(), [0, 0.45, 0.085], undefined, 0.008), box(0.03, 0.04, 0.05, steel(), [0, 0.65, 0.07], undefined, 0.008),
], at, turn)

const tub = (at, turn) => {
  const body = new THREE.Mesh(box(1.7, 0.5, 1.15, paint('#23272d', { rough: 0.35, coat: 0.4 }), undefined, undefined, 0.13).geometry, paint('#23272d', { rough: 0.35, coat: 0.4 }))
  const points = body.geometry.attributes.position
  for (let i = 0; i < points.count; i++) { const k = 0.86 + 0.14 * (points.getY(i) / 0.5 + 0.5); points.setX(i, points.getX(i) * k); points.setZ(i, points.getZ(i) * k) }
  body.geometry.computeVertexNormals(); body.position.y = 0.25; body.castShadow = body.receiveShadow = true
  const lid = paint('#eaf3f7', { rough: 0.12, coat: 1 })
  return group([body, box(1.79, 0.055, 1.24, lid, [0, 0.52, 0], undefined, 0.027), box(1.5, 0.05, 0.95, lid, [0, 0.555, 0], undefined, 0.025), box(1.34, 0.012, 0.8, paint('#d7e5ec', { rough: 0.12, coat: 1 }), [0, 0.582, 0], undefined, 0.005)], at, turn)
}

const notebook = (dark, light, at, turn) => group([
  box(1.5, 2.1, 0.03, paint(dark, { rough: 0.5 }), [0, 0, -0.1], undefined, 0.012), box(1.44, 2.04, 0.16, matt('#fbfaf5'), [0.02, 0, 0], undefined, 0.01),
  ...Array.from({ length: 7 }, (_, i) => box(1.445, 2.045, 0.003, matt('#d9d6cc'), [0.02, 0, -0.066 + i * 0.022], undefined, 0.001)),
  box(1.5, 2.1, 0.03, paint(dark, { rough: 0.5 }), [0, 0, 0.1], undefined, 0.012),
  decal(1.5, 2.1, print(900, 1260, (pen, w, h) => {
    fade(pen, light, dark, w, h); pen.fillStyle = '#ffffff18'; pen.beginPath(); pen.arc(800, 1130, 420, 0, PI * 2); pen.fill(); pen.beginPath(); pen.arc(860, 1050, 250, 0, PI * 2); pen.fill()
    pen.fillStyle = '#ffffff'; pen.beginPath(); pen.roundRect(230, 250, 500, 250, 22); pen.fill()
    say(pen, 'NOTEBOOK', 480, 335, 72, dark, 800, 3); say(pen, 'A5  ·  160 PAGES  ·  RULED', 480, 420, 28, '#5a6570', 600, 2)
  }), [0, 0, 0.1165]),
  ...Array.from({ length: 22 }, (_, i) => ring(0.135, 0.014, steel('#aab4bf'), [-0.71, -0.96 + i * 0.0914, 0], [PI / 2, 0, 0])),
], at, turn)

const studio = ['#ffffff', '#e9edf1']
/** name of the file: [light colour, darker colour, what is in it, turn of the whole] */
const products = {
  box: [...studio, () => [carton(1.75, 1.2, 1.35, [-0.12, 0, -0.25], [0, 0, 0], cartonMarks), carton(1, 0.66, 0.8, [0.72, 0, 0.98], [0, -0.32, 0], cartonMarks)], 0.42],
  bubble: [...studio, () => {
    const film = new THREE.MeshPhysicalMaterial({ color: '#cfe8f6', clearcoat: 1, opacity: 0.93, roughness: 0.16, transparent: true })
    const drops = (r, h, rows) => {
      const each = Math.floor((PI * 2 * r) / 0.115)
      const made = new THREE.InstancedMesh(new THREE.SphereGeometry(0.047, 18, 12), new THREE.MeshPhysicalMaterial({ clearcoat: 1, color: '#e6f4fb', roughness: 0.08 }), rows * each)
      for (let y = 0; y < rows; y++) for (let i = 0; i < each; i++) {
        const angle = ((i + (y % 2) / 2) / each) * PI * 2
        made.setMatrixAt(y * each + i, new THREE.Matrix4().makeTranslation(cos(angle) * r, 0.07 + (y * (h - 0.14)) / (rows - 1), sin(angle) * r))
      }
      made.castShadow = made.receiveShadow = true
      return made
    }
    const big = (at, turn) => group([roll(0.62, 0.2, 1.9, film, kraft(), [0, 0, 0]), drops(0.625, 1.9, 18), ...[0.3, 0.38, 0.46, 0.54].map((r) => ring(r, 0.012, '#a9cfe4', [0, 1.915, 0], [PI / 2, 0, 0]))], at, turn)
    return [big([-0.35, 0, -0.2]), group([big([0, 0, 0])], [0.72, 0.4, 0.95], [PI / 2, 0, 1.15], 0.62)]
  }, 0.1],
  tape: [...studio, () => {
    const film = (color) => paint(color, { rough: 0.12, coat: 1 })
    return [roll(0.72, 0.44, 0.42, film('#c99657'), kraft(), [-0.25, 0, -0.1]), roll(0.72, 0.44, 0.42, film('#d5a566'), kraft(), [-0.2, 0.45, -0.06]), roll(0.72, 0.44, 0.42, film('#c99657'), kraft(), [-0.27, 0.9, -0.12]),
      roll(0.72, 0.44, 0.42, film('#eadfc6'), kraft(), [0.95, 0.735, 0.72], [PI / 2, 0, -0.55])]
  }, 0.1],
  carry: [...studio, () => {
    const bag = (color, inside, ink, at, turn, scale) => {
      const [w, h, d] = [1.2, 1.55, 0.56]
      const skin = matt(color)
      const handle = (z) => wire([[-0.27, h - 0.12, z], [-0.27, h + 0.16, z], [-0.14, h + 0.36, z], [0.14, h + 0.36, z], [0.27, h + 0.16, z], [0.27, h - 0.12, z]], 0.026, matt('#a87945'))
      return group([box(w, h, 0.022, skin, [0, h / 2, d / 2], undefined, 0.004), box(w, h, 0.022, skin, [0, h / 2, -d / 2], undefined, 0.004), box(w, 0.02, d, skin, [0, 0.01, 0], undefined, 0.004),
        ...[-1, 1].flatMap((side) => [box(0.02, h, d * 0.52, skin, [side * (w / 2 - 0.035), h / 2, d * 0.24], [0, side * 0.26, 0], 0.004), box(0.02, h, d * 0.52, skin, [side * (w / 2 - 0.035), h / 2, -d * 0.24], [0, side * -0.26, 0], 0.004)]),
        box(w * 0.94, 0.01, d * 0.9, matt(inside), [0, h * 0.7, 0], undefined, 0.002), handle(d / 2 + 0.02), handle(-d / 2 + 0.03),
        decal(0.72, 0.9, print(720, 900, (pen) => {
          pen.fillStyle = ink; pen.beginPath(); pen.moveTo(360, 130); pen.bezierCurveTo(620, 200, 600, 480, 360, 560); pen.bezierCurveTo(120, 480, 100, 200, 360, 130); pen.fill()
          pen.strokeStyle = color; pen.lineWidth = 14; pen.beginPath(); pen.moveTo(360, 230); pen.lineTo(360, 640); for (const y of [320, 400, 470]) { pen.moveTo(360, y + 50); pen.lineTo(260, y - 20); pen.moveTo(360, y + 50); pen.lineTo(460, y - 20) } pen.stroke()
          say(pen, 'ECO BAG', 360, 725, 76, ink, 800, 8); say(pen, '100% KRAFT PAPER', 360, 800, 32, ink, 600, 4)
        }), [0, h * 0.44, d / 2 + 0.014], undefined, { coat: 0, rough: 0.9 })], at, turn, scale)
    }
    return [bag('#cd9d68', '#99693a', '#2d5a3d', [-0.3, 0, 0], [0, 0.1, 0], 1), bag('#f6f1e8', '#cfc6b6', '#2d5a3d', [0.86, 0, 0.55], [0, -0.3, 0], 0.72)]
  }, 0.25],
  rice: [...studio, () => [
    pouch(1.35, 1.95, 0.6, '#0d5c47', bagPrint('#0b4a3a', '#12805f', '#e9c46a', 'PREMIUM', ['BASMATI', 'RICE'], '25 KG', (pen, w) => { for (let i = 0; i < 9; i++) grain(pen, w / 2 - 150 + i * 38, 765 + sin(i * 2) * 14, 25, '#d9b45b', (i % 3) - 1) }), [-0.32, 0, -0.2], [0, 0.12, 0]),
    bowl(wood(), [0.8, 0, 0.68], 0.86), group([spun([[0.56, 0.4], [0.4, 0.52], [0.2, 0.6], [0, 0.62]], matt('#f8f1df')), ...heap(420, 0.53, 0.64, (at, angle) => pill(0.012, 0.062, '#fffaf0', [at[0], at[1] + 0.008, at[2]], [PI / 2, 0, angle * 5]))], [0.8, 0, 0.68], undefined, 0.86),
  ], 0.05],
  flour: [...studio, () => [
    pouch(1.35, 1.95, 0.6, '#b9854c', bagPrint('#7a4a1c', '#d8a566', '#fff0d2', 'STONE GROUND', ['WHEAT', 'ATTA'], '25 KG', (pen, w) => { wheat(pen, w / 2 - 95, 770, 58, '#c08a3e'); wheat(pen, w / 2, 755, 68, '#c08a3e'); wheat(pen, w / 2 + 95, 770, 58, '#c08a3e') }), [-0.32, 0, -0.2], [0, 0.12, 0]),
    bowl(wood(), [0.8, 0, 0.68], 0.86), spun([[0.5, 0.35], [0.44, 0.42], [0.27, 0.53], [0.1, 0.62], [0, 0.63]], matt('#f3e4c8'), [0.8, 0, 0.68]),
  ], 0.05],
  sugar: [...studio, () => [
    pouch(1.35, 1.95, 0.6, '#1d4fa3', bagPrint('#143a80', '#3b7be0', '#ffffff', 'PURE & CLEAN', ['WHITE', 'SUGAR'], '50 KG', (pen, w) => { for (let i = 0; i < 7; i++) { pen.save(); pen.translate(w / 2 - 150 + i * 50, 765); pen.rotate(i * 0.7); pen.fillStyle = '#8fb6ee'; pen.fillRect(-14, -14, 28, 28); pen.restore() } }), [-0.32, 0, -0.2], [0, 0.12, 0]),
    bowl(paint('#f4f8fb', { rough: 0.12, coat: 1 }), [0.8, 0, 0.68], 0.86), group([spun([[0.55, 0.4], [0.4, 0.5], [0.2, 0.58], [0, 0.6]], matt('#ffffff')), ...heap(520, 0.53, 0.62, (at, angle) => box(0.024, 0.024, 0.024, paint('#ffffff', { rough: 0.1, coat: 1 }), at, [angle, angle * 2, 0], 0.003))], [0.8, 0, 0.68], undefined, 0.86),
    ...[[0.05, 0.98, 0.3], [0.28, 1.16, 0.9]].map(([x, z, turn]) => box(0.17, 0.17, 0.17, matt('#ffffff'), [x, 0.085, z], [0, turn, 0], 0.02)),
  ], 0.05],
  oil: [...studio, () => {
    const oil = new THREE.MeshPhysicalMaterial({ attenuationColor: '#f0a400', attenuationDistance: 0.8, clearcoat: 1, color: '#f7b91c', roughness: 0.06 })
    const label = print(1500, 640, (pen, w, h) => {
      fade(pen, '#fffdf3', '#ffefb8', w, h); pen.fillStyle = '#2f7d32'; pen.fillRect(0, 0, w, 46); pen.fillRect(0, h - 46, w, 46)
      const [x, y] = [560, 320]; for (let i = 0; i < 18; i++) { pen.save(); pen.translate(x, y); pen.rotate((i * PI) / 9); pen.fillStyle = i % 2 ? '#ffb300' : '#ffc832'; pen.beginPath(); pen.ellipse(0, -112, 27, 62, 0, 0, PI * 2); pen.fill(); pen.restore() }
      pen.fillStyle = '#6b3d14'; pen.beginPath(); pen.arc(x, y, 70, 0, PI * 2); pen.fill(); for (let i = 0; i < 60; i++) { const a = i * 2.4; const r = 8.4 * Math.sqrt(i); pen.fillStyle = '#96602a'; pen.beginPath(); pen.arc(x + cos(a) * r, y + sin(a) * r, 4, 0, PI * 2); pen.fill() }
      say(pen, 'SUNFLOWER', 905, 235, 74, '#2f7d32', 800, 2); say(pen, 'REFINED OIL', 905, 325, 58, '#c56a00', 800, 4); say(pen, 'LIGHT  ·  HEALTHY', 905, 405, 32, '#6b7280', 600, 4)
    })
    const bottle = (at, scale) => group([
      spun([[0, 0], [0.46, 0.005], [0.53, 0.06], [0.55, 0.3], [0.52, 0.44], [0.55, 0.56], [0.555, 0.9], [0.55, 1.24], [0.47, 1.52], [0.25, 1.78], [0.19, 1.9], [0.19, 2.02]], oil),
      around(0.572, 0.62, label, [0, 0.9, 0]), rod(0.225, 0.225, 0.2, '#d9342b', [0, 2.1, 0]), ring(0.222, 0.02, '#b7251d', [0, 2.01, 0], [PI / 2, 0, 0]),
      ...Array.from({ length: 28 }, (_, i) => box(0.014, 0.17, 0.02, '#c22c24', [cos((i * PI) / 14) * 0.226, 2.1, sin((i * PI) / 14) * 0.226], [0, (-i * PI) / 14, 0], 0.005)),
    ], at, undefined, scale)
    return [bottle([-0.38, 0, -0.1], 1), bottle([0.66, 0, 0.4], 0.72)]
  }, 0],
  paper: [...studio, () => {
    const top = print(1000, 1414, (pen, w, h) => { fade(pen, '#1f5fd6', '#0c3a95', w, h); pen.fillStyle = '#ffffff'; pen.beginPath(); pen.moveTo(0, 560); pen.lineTo(w, 380); pen.lineTo(w, 1010); pen.lineTo(0, 1190); pen.fill()
      say(pen, 'COPIER PAPER', w / 2, 250, 88, '#ffffff', 800, 6); say(pen, 'A4', w / 2, 770, 400, '#1450bd'); say(pen, '75 GSM  ·  500 SHEETS', w / 2, 1290, 56, '#ffffff', 700, 4) })
    const edge = print(1000, 180, (pen, w, h) => { fade(pen, '#174fb8', '#0c3a95', w, h); say(pen, 'A4  ·  COPIER PAPER  ·  75 GSM', w / 2, h / 2, 54, '#ffffff', 700, 5) })
    const ream = (y, turn) => group([box(1.5, 0.29, 2.12, paint('#1450bd', { rough: 0.3 }), [0, 0.145, 0], undefined, 0.02), decal(1.5, 2.12, top, [0, 0.292, 0], [-PI / 2, 0, 0]), decal(1.46, 0.25, edge, [0, 0.145, 1.062])], [0, y, 0], [0, turn, 0])
    return [ream(0, 0), ream(0.292, -0.015), ream(0.584, 0.01), ...Array.from({ length: 16 }, (_, i) => box(1.05, 0.006, 1.48, matt(i % 2 ? '#ffffff' : '#f1f4f8'), [1.42, 0.004 + i * 0.0075, 0.45], [0, -0.35 + i * 0.004, 0], 0.001))]
  }, 0.45],
  pens: [...studio, () => {
    const face = print(900, 640, (pen, w, h) => { fade(pen, '#ffffff', '#eaf1ff', w, h); pen.fillStyle = '#1c4fc4'; pen.fillRect(0, 0, w, 150); pen.fillRect(0, h - 40, w, 40); say(pen, 'BALL PENS', w / 2, 78, 84, '#ffffff', 800, 6); say(pen, '50', w / 2 - 150, 350, 250, '#1c4fc4'); say(pen, 'SMOOTH', w / 2 + 190, 300, 58, '#24324d', 800, 2); say(pen, 'BLUE INK', w / 2 + 190, 375, 50, '#1c4fc4', 700, 2); say(pen, '0.7 mm', w / 2 + 190, 445, 42, '#6b7280', 600, 2) })
    const pens = Array.from({ length: 24 }, (_, i) => pen3d(i % 5 === 2 ? '#2b67e8' : '#1746b8', [-0.62 + (i % 8) * 0.177, 0.98 + ((i * 7) % 5) * 0.02, -0.2 + Math.floor(i / 8) * 0.2], [0, (i * 1.7) % 1 - 0.5, (((i * 5) % 7) - 3) * 0.012]))
    return [box(1.6, 0.04, 0.76, matt('#dfe8fb'), [0, 0.02, 0]), box(1.6, 1.12, 0.03, matt('#ffffff'), [0, 0.56, 0.38], undefined, 0.01), box(1.6, 1.12, 0.03, matt('#c9d7f5'), [0, 0.56, -0.38], undefined, 0.01), ...[-1, 1].map((side) => box(0.03, 1.12, 0.76, matt('#1c4fc4'), [side * 0.8, 0.56, 0], undefined, 0.01)),
      decal(1.57, 1.1, face, [0, 0.56, 0.398]), ...pens, pen3d('#1746b8', [0.1, 0.075, 1.02], [PI / 2, 0, PI / 2 - 0.22]), pen3d('#2b67e8', [0.2, 0.075, 1.32], [PI / 2, 0, PI / 2 + 0.06])]
  }, 0.3],
  note: [...studio, () => [notebook('#0c6b5c', '#17a28a', [-0.42, 1.03, -0.25], [-0.16, 0.12, 0]), notebook('#c33a55', '#f0718a', [0.62, 0.98, 0.42], [-0.2, -0.2, 0]), pen3d('#1f2937', [0.1, 0.07, 1.32], [PI / 2, 0, PI / 2 - 0.12])], 0.05],
  stapler: [...studio, () => {
    const side = new THREE.Shape(); side.moveTo(-1.15, 0.42); side.lineTo(1.12, 0.3); side.quadraticCurveTo(1.27, 0.34, 1.24, 0.5); side.quadraticCurveTo(1.15, 0.68, 0.75, 0.74); side.quadraticCurveTo(-0.3, 0.98, -0.95, 0.9); side.quadraticCurveTo(-1.24, 0.84, -1.22, 0.6); side.closePath()
    const base = new THREE.Shape(); base.moveTo(-1.25, 0); base.lineTo(1.25, 0); base.quadraticCurveTo(1.32, 0.02, 1.28, 0.09); base.lineTo(-0.6, 0.13); base.quadraticCurveTo(-0.8, 0.16, -0.85, 0.42); base.lineTo(-1.2, 0.42); base.quadraticCurveTo(-1.32, 0.2, -1.25, 0)
    const pins = print(500, 260, (pen, w, h) => { fade(pen, '#ffffff', '#e8f6f3', w, h); pen.fillStyle = '#0d8a76'; pen.fillRect(0, 0, w, 74); say(pen, 'STAPLES', w / 2, 38, 46, '#ffffff', 800, 4); say(pen, 'No. 10', w / 2, 165, 78, '#0d8a76') })
    return [cut(base, 0.44, paint('#2b323c', { rough: 0.35 }), [0, 0, -0.22]), cut(side, 0.36, paint('#0f9c86', { rough: 0.16, coat: 1 }), [0, 0.02, -0.18], undefined, 0.055), box(2.05, 0.11, 0.3, steel(), [0.1, 0.36, 0], [0, 0, -0.052], 0.02), box(0.3, 0.016, 0.26, steel('#dbe2e8'), [1.06, 0.125, 0], undefined, 0.006),
      rod(0.07, 0.07, 0.5, steel(), [-1.02, 0.56, 0], [PI / 2, 0, 0]), group([box(0.72, 0.3, 0.4, '#ffffff', [0, 0.15, 0], undefined, 0.015), decal(0.71, 0.29, pins, [0, 0.15, 0.203])], [0.2, 0, 0.95], [0, -0.25, 0]),
      ...[0, 1].map((i) => group([box(0.5, 0.02, 0.05, steel(), [0, 0.14, 0], undefined, 0.004), ...[-1, 1].map((s) => box(0.5, 0.12, 0.008, steel('#b5bfca'), [0, 0.075, s * 0.05], undefined, 0.002))], [0.98 + i * 0.14, 0, 0.95 + i * 0.24], [0, 0.4 + i * 0.5, 0]))]
  }, 0.35],
  cups: [...studio, () => [...Array.from({ length: 9 }, (_, i) => cup([-0.5, i * 0.115, -0.3])), cup([0.42, 0, 0.12]), cup([-0.02, 0, 0.88]),
    rod(0.37, 0.37, 0.01, paint('#4a2612', { rough: 0.08, coat: 1 }), [0.42, 0.78, 0.12])], 0],
  pot: [...studio, () => {
    const metal = paint('#f3f6f8', { coat: 0.3, metal: 0.72, rough: 0.2 })
    return [spun([[0, 0], [0.86, 0.005], [0.93, 0.06], [0.94, 0.3], [0.94, 1.12]], metal), ring(0.945, 0.03, metal, [0, 1.13, 0], [PI / 2, 0, 0]), ring(0.942, 0.008, steel('#9aa5b0'), [0, 0.95, 0], [PI / 2, 0, 0]),
      spun([[0.955, 1.16], [0.93, 1.19], [0.75, 1.28], [0.4, 1.38], [0, 1.41]], metal), ring(0.95, 0.022, metal, [0, 1.17, 0], [PI / 2, 0, 0]), rod(0.06, 0.09, 0.1, metal, [0, 1.45, 0]), spun([[0, 1.5], [0.15, 1.51], [0.19, 1.56], [0.15, 1.62], [0, 1.635]], paint('#22272e', { rough: 0.3 })),
      ...[-1, 1].flatMap((side) => [wire([[side * 0.93, 0.92, -0.24], [side * 1.17, 0.94, -0.21], [side * 1.24, 0.94, 0], [side * 1.17, 0.94, 0.21], [side * 0.93, 0.92, 0.24]], 0.045, metal), ...[-0.24, 0.24].map((z) => box(0.03, 0.16, 0.14, metal, [side * 0.925, 0.92, z], [0, side * z * -1, 0], 0.012))])]
  }, 0.3],
  tray: [...studio, () => [tub([-0.25, 0, -0.35]), tub([-0.22, 0.585, -0.33], [0, 0.03, 0]), tub([-0.27, 1.17, -0.36], [0, -0.03, 0]), tub([0.55, 0, 1.05], [0, -0.28, 0])], 0.35],
  napkin: [...studio, () => {
    const band = print(1200, 300, (pen, w, h) => { fade(pen, '#7c5cc4', '#5b3fa6', w, h, true); say(pen, 'SOFT NAPKINS', w / 2, 120, 92, '#ffffff', 800, 6); say(pen, '100 SHEETS  ·  2 PLY', w / 2, 215, 44, '#e9e0ff', 600, 5) })
    const stack = Array.from({ length: 34 }, (_, i) => box(1.62, 0.026, 1.62, matt(i % 2 ? '#ffffff' : '#f0eef5'), [sin(i * 3) * 0.008, 0.013 + i * 0.027, cos(i * 5) * 0.008], [0, sin(i * 7) * 0.008, 0], 0.011))
    const fan = Array.from({ length: 5 }, (_, i) => group([box(0.8, 0.02, 0.8, matt(i % 2 ? '#ffffff' : '#f3f1f8'), [0.4, 0, 0.4], undefined, 0.008)], [0.62, 0.012 + i * 0.022, 0.72], [0, -0.55 + i * 0.17, 0]))
    return [...stack, box(1.7, 0.945, 0.6, paint('#6a4db3', { rough: 0.35 }), [0, 0.4725, 0], undefined, 0.02), decal(1.1, 0.28, band, [0, 0.948, 0], [-PI / 2, 0, 0]), ...fan]
  }, 0.5],
}

await drawAll(products, { reach: 0.98, render: 1500, shade: 0.24, size: 900 })
