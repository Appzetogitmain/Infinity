/**
 * The drawings of design/grocery/art.mjs. Runs in the browser, so it cannot use anything from outside.
 * `E` has the 3D objects by name, `save` keeps a picture and `svg` draws lines on a grid of 24.
 * `tabs` has the icons of Phosphor by the name they get in the app.
 */
export async function drawAll(E, save, svg, tabs) {
  const YELLOW = '#F8CA46'
  const INK = '#1F1F1F'

  /* ---------- Tools ---------- */

  const put = (c, name, x, y, size, { turn = 0, flip = false, shadow = 0.26, alpha = 1 } = {}) => {
    c.save()
    c.globalAlpha = alpha
    c.translate(x, y)
    c.rotate((turn * Math.PI) / 180)
    if (flip) c.scale(-1, 1)
    c.shadowColor = `rgba(10,30,30,${shadow})`
    c.shadowBlur = 10
    c.shadowOffsetX = 3
    c.shadowOffsetY = 6
    c.drawImage(E[name], -size / 2, -size / 2, size, size)
    c.restore()
  }
  /** A gradient. Without `to` it goes down from the top. */
  const shade = (c, stops, [x0, y0, x1, y1]) => {
    const g = c.createLinearGradient(x0, y0, x1, y1)
    stops.forEach((stop, i) => (Array.isArray(stop) ? g.addColorStop(...stop) : g.addColorStop(i / (stops.length - 1), stop)))
    return g
  }
  const words = (c, text, x, y, { size, font = 'Figtree', weight = 800, fill = '#fff', space = 0, max, align = 'center' }) => {
    c.font = `${weight} ${size}px '${font}'`
    c.letterSpacing = `${space}px`
    if (max && c.measureText(text).width > max) c.font = `${weight} ${(size * max) / c.measureText(text).width}px '${font}'`
    c.textAlign = align
    c.textBaseline = 'middle'
    c.fillStyle = fill
    c.fillText(text, x, y)
    c.letterSpacing = '0px'
  }
  const star = (c, x, y, r, fill) => {
    c.beginPath()
    c.moveTo(x, y - r)
    for (const [cx, cy] of [[r, 0], [0, r], [-r, 0], [0, -r]]) c.quadraticCurveTo(x, y, x + cx, y + cy)
    c.fillStyle = fill
    c.fill()
  }
  /** Stands a pack on its bottom middle, with a soft shadow, and paints on it with `inside`. */
  const pack = (c, x, y, turn, path, base, inside) => {
    c.save()
    c.translate(x, y)
    c.rotate((turn * Math.PI) / 180)
    c.shadowColor = 'rgba(10,30,30,.28)'
    c.shadowBlur = 10
    c.shadowOffsetX = 3
    c.shadowOffsetY = 6
    c.fillStyle = base
    c.fill(path)
    c.shadowColor = 'transparent'
    c.clip(path)
    inside()
    c.restore()
  }
  const gloss = (c, w, h) => {
    c.fillStyle = shade(c, [[0, 'rgba(0,0,0,.16)'], [0.1, 'rgba(255,255,255,.4)'], [0.26, 'rgba(255,255,255,0)'], [0.72, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,.3)']], [-w / 2, 0, w / 2, 0])
    c.fillRect(-w / 2 - 4, -h - 4, w + 8, h + 8)
  }

  /** A soft pack with pressed ends: flour, chips, spices. */
  const pouch = (c, x, y, w, h, { base, deep, name, ink = '#fff', plate, pic, turn = 0 }) => {
    const p = new Path2D(`M${-w / 2} ${-h}H${w / 2}Q${w / 2 - 5} ${-h * 0.86} ${w / 2 + 1} ${-h * 0.5}Q${w / 2 - 4} ${-h * 0.14} ${w / 2} 0H${-w / 2}Q${-w / 2 + 5} ${-h * 0.14} ${-w / 2 - 1} ${-h * 0.5}Q${-w / 2 + 4} ${-h * 0.86} ${-w / 2} ${-h}Z`)
    pack(c, x, y, turn, p, base, () => {
      c.fillStyle = shade(c, [base, deep], [0, -h, 0, 0])
      c.fillRect(-w, -h, w * 2, h)
      if (plate) {
        c.fillStyle = plate
        c.beginPath()
        c.ellipse(0, -h * 0.68, w * 0.42, h * 0.15, 0, 0, 7)
        c.fill()
      }
      if (pic) for (const [object, px, py, size, tilt = 0] of pic) put(c, object, px * w, -py * h, size * w, { shadow: 0.2, turn: tilt })
      words(c, name, 0, -h * 0.68, { fill: ink, max: w * 0.74, size: w * 0.3 })
      gloss(c, w, h)
      for (const top of [-h, -h * 0.07]) {
        c.fillStyle = 'rgba(255,255,255,.22)'
        c.fillRect(-w, top, w * 2, h * 0.07)
        c.fillStyle = 'rgba(0,0,0,.12)'
        for (let i = -w / 2; i < w / 2; i += 4) c.fillRect(i, top, 1.4, h * 0.07)
      }
    })
  }
  /** A paper box with its side in the shade. */
  const box = (c, x, y, w, h, { base, deep, name, ink = '#fff', pic, turn = 0, side = 0.16, band, at = 0.75 }) => {
    const s = w * side
    const p = new Path2D(`M${-w / 2} ${-h}L${-w / 2 + s} ${-h - s * 0.7}H${w / 2 + s}V${-s * 0.7}L${w / 2} 0H${-w / 2}Z`)
    pack(c, x, y, turn, p, deep, () => {
      c.fillStyle = 'rgba(255,255,255,.35)'
      c.fillRect(-w, -h - s, w * 2.4, s)
      c.fillStyle = deep
      c.beginPath()
      c.moveTo(w / 2, 0)
      c.lineTo(w / 2, -h)
      c.lineTo(w / 2 + s, -h - s * 0.7)
      c.lineTo(w / 2 + s, 0)
      c.fill()
      c.fillStyle = 'rgba(0,0,0,.22)'
      c.fill()
      c.fillStyle = shade(c, [base, deep], [0, -h, 0, 0])
      c.fillRect(-w / 2, -h, w, h)
      if (band) {
        c.fillStyle = band
        c.fillRect(-w / 2, -h * 0.9, w, h * 0.3)
      }
      if (pic) for (const [object, px, py, size, tilt = 0] of pic) put(c, object, px * w, -py * h, size * w, { shadow: 0.2, turn: tilt })
      words(c, name, 0, -h * at, { fill: ink, max: w * 0.82, size: w * 0.32 })
      c.fillStyle = shade(c, ['rgba(255,255,255,.28)', 'rgba(255,255,255,0)'], [-w / 2, 0, 0, 0])
      c.fillRect(-w / 2, -h, w, h)
    })
  }
  /** A bottle: a body, shoulders, a neck and a cap. `clear` lets the drink show above the label. */
  const bottle = (c, x, y, w, h, { base, deep = base, cap, name, ink = '#fff', label, neck = 0.36, shoulder = 0.24, capHigh = 0.12, pic, turn = 0 }) => {
    const n = (w * neck) / 2
    const top = -h * (1 - capHigh)
    const wide = -h * (1 - capHigh - shoulder)
    const p = new Path2D(`M${-n} ${top}H${n}V${top + 5}C${n} ${top + h * shoulder * 0.55} ${w / 2} ${wide - h * 0.07} ${w / 2} ${wide + 6}V${-10}Q${w / 2} 0 ${w / 2 - 10} 0H${-w / 2 + 10}Q${-w / 2} 0 ${-w / 2} -10V${wide + 6}C${-w / 2} ${wide - h * 0.07} ${-n} ${top + h * shoulder * 0.55} ${-n} ${top + 5}Z`)
    const lid = new Path2D()
    lid.roundRect(-n - 3, -h, n * 2 + 6, h * capHigh + 2, 4)
    pack(c, x, y, turn, lid, cap, () => gloss(c, n * 2 + 6, h))
    pack(c, x, y, turn, p, base, () => {
      c.fillStyle = shade(c, [base, deep], [0, -h, 0, 0])
      c.fillRect(-w, -h, w * 2, h)
      if (label) {
        c.fillStyle = label
        c.fillRect(-w, -h * 0.52, w * 2, h * 0.36)
      }
      if (pic) for (const [object, px, py, size, tilt = 0] of pic) put(c, object, px * w, -py * h, size * w, { shadow: 0.15, turn: tilt })
      if (name) words(c, name, 0, -h * (pic ? 0.43 : 0.34), { fill: ink, max: w * 0.8, size: w * 0.34 })
      gloss(c, w, h)
    })
  }
  /** A wide jar or a tub with a lid. */
  const jar = (c, x, y, w, h, { base, deep = base, lid, name, ink = '#fff', label, round = 12, lidHigh = 0.2, pic, turn = 0 }) => {
    const body = new Path2D()
    body.roundRect(-w / 2, -h * (1 - lidHigh) - 3, w, h * (1 - lidHigh) + 3, [6, 6, round, round])
    const cover = new Path2D()
    cover.roundRect(-w / 2 - 3, -h, w + 6, h * lidHigh, 5)
    pack(c, x, y, turn, body, base, () => {
      c.fillStyle = shade(c, [base, deep], [0, -h, 0, 0])
      c.fillRect(-w, -h, w * 2, h)
      if (label) {
        c.fillStyle = label
        c.fillRect(-w, -h * 0.64, w * 2, h * 0.44)
      }
      if (pic) for (const [object, px, py, size, tilt = 0] of pic) put(c, object, px * w, -py * h, size * w, { shadow: 0.15, turn: tilt })
      if (name) words(c, name, 0, -h * (pic ? 0.53 : 0.42), { fill: ink, max: w * 0.82, size: w * 0.28 })
      gloss(c, w, h)
    })
    pack(c, x, y, turn, cover, lid, () => gloss(c, w + 6, h))
  }
  /** A tube of cream that stands on its cap. */
  const tube = (c, x, y, w, h, { base, deep = base, cap, name, ink = '#fff', turn = 0 }) => {
    const p = new Path2D(`M${-w / 2} ${-h}H${w / 2}L${w * 0.36} ${-h * 0.16}Q${w * 0.34} ${-h * 0.1} ${w * 0.26} ${-h * 0.1}H${-w * 0.26}Q${-w * 0.34} ${-h * 0.1} ${-w * 0.36} ${-h * 0.16}Z`)
    const lid = new Path2D()
    lid.roundRect(-w * 0.27, -h * 0.13, w * 0.54, h * 0.13, 4)
    pack(c, x, y, turn, lid, cap, () => gloss(c, w * 0.54, h))
    pack(c, x, y, turn, p, base, () => {
      c.fillStyle = shade(c, [base, deep], [0, -h, 0, 0])
      c.fillRect(-w, -h, w * 2, h)
      words(c, name, 0, -h * 0.58, { fill: ink, max: w * 0.7, size: w * 0.32 })
      gloss(c, w, h)
      c.fillStyle = 'rgba(0,0,0,.12)'
      c.fillRect(-w, -h, w * 2, h * 0.05)
    })
  }

  /* ---------- Icons ---------- */

  const icon = (name, inside) => save(name, 96, 96, (c) => svg(c, inside, 96), 'png')
  const line = (...parts) => parts.map((part) => (part.startsWith('<') ? part : `<path d="${part}"/>`)).join('')
  // The row of categories under the search box, of which the app picks one by the name of the category, and the ways to pay.
  for (const [name, body] of Object.entries(tabs)) await icon(name.startsWith('pay-') ? name : `tab-${name}`, `<g transform="scale(.09375)" fill="#000" stroke="none">${body}</g>`)

  // The bar at the bottom. The app gives them their colour; the open one is filled.
  const roof = 'M4.200 9.700 10.500 4.600a2.400 2.400 0 0 1 3 0l6.300 5.100c.6.500.9 1.200.9 1.900v6.700a3 3 0 0 1-3 3H6.300a3 3 0 0 1-3-3v-6.700c0-.7.3-1.400.9-1.900z'
  const smile = '<path d="M8.700 15.700c1.900 1.700 4.700 1.700 6.600 0" stroke-width="1.900"/>'
  await icon('nav-home', `<g stroke-width="1.900">${line(roof)}</g>${smile}`)
  await icon('nav-home-on', `<mask id="h"><rect width="24" height="24" fill="#fff" stroke="none"/><g stroke="#000">${smile}</g></mask><g fill="#000" stroke-width="1.900" mask="url(#h)">${line(roof)}</g>`)
  const boxes = '<rect x="3.300" y="3.300" width="7.200" height="7.200" rx="2.200"/><rect x="3.300" y="13.500" width="7.200" height="7.200" rx="2.200"/><rect x="13.500" y="13.500" width="7.200" height="7.200" rx="2.200"/><circle cx="17.100" cy="6.900" r="3.800"/>'
  await icon('nav-grid', `<g stroke-width="1.900">${boxes}</g>`)
  await icon('nav-grid-on', `<g fill="#000" stroke-width="1.900">${boxes}</g>`)

  await icon('find', '<g stroke-width="2.200"><circle cx="10.700" cy="10.700" r="7.600"/><path d="m16.500 16.500 4.600 4.600"/></g>')
  await icon('mic-full', `<rect x="8.200" y="2.300" width="7.600" height="12" rx="3.800" fill="#000" stroke="none"/><path d="M5.200 11.300a6.800 6.800 0 0 0 13.600 0M12 18.200v3.200" stroke-width="1.900"/>`)
  await icon('pie', '<circle cx="12" cy="12" r="9.600" stroke-width="2.100"/><path d="M12 12V5a7 7 0 1 0 7 7z" fill="#000" stroke="none"/>')
  await icon('caret', '<path d="M5.500 9h13L12 16.200z" fill="#000" stroke-width="1.600"/>')
  await icon('eye', '<path d="M2 12s3.700-6.500 10-6.500S22 12 22 12s-3.700 6.500-10 6.500S2 12 2 12z" stroke-width="1.700"/><circle cx="12" cy="12" r="2.900" stroke-width="1.700"/>')
  // The hollow corner beside a tab that hangs from a card.
  await save('ear', 36, 36, (c) => {
    c.beginPath()
    c.moveTo(0, 0)
    c.lineTo(36, 0)
    c.lineTo(36, 36)
    c.bezierCurveTo(36, 14, 22, 0, 0, 0)
    c.fill()
  }, 'png')
  /* ---------- Cut-outs for tiles and cards. They stand on the line at 226. ---------- */

  const cut = (name, paint) => save(`art-${name}`, 330, 250, paint)
  const FLOOR = 226

  await cut('veg', (c) => {
    put(c, 'Banana', 238, 80, 120)
    put(c, 'Leafy green', 172, 88, 116)
    put(c, 'Watermelon', 90, 132, 152)
    put(c, 'Broccoli', 262, 158, 108)
    put(c, 'Carrot', 200, 172, 96, { turn: 20 })
    put(c, 'Tomato', 146, 184, 88)
    put(c, 'Mango', 74, 188, 78)
  })
  await cut('atta', (c) => {
    pouch(c, 106, FLOOR - 4, 112, 160, { base: '#2E8B3D', deep: '#14582A', name: 'DAL', pic: [['Beans', 0, 0.34, 0.66]] })
    pouch(c, 212, FLOOR, 134, 196, { base: '#E8C27A', deep: '#B98534', ink: '#fff', name: 'ATTA', pic: [['Sheaf of rice', 0, 0.32, 0.72]], plate: '#C2202E' })
    put(c, 'Cooked rice', 84, 190, 84)
  })
  await cut('masala', (c) => {
    bottle(c, 92, FLOOR - 2, 88, 190, { base: '#FFD54A', cap: '#E5A400', deep: '#F0A90C', label: '#D7261E', name: 'OIL' })
    pouch(c, 208, FLOOR, 136, 188, { base: '#3B3231', deep: '#D3201B', name: 'MASALA', pic: [['Hot pepper', 0, 0.32, 0.78]] })
    put(c, 'Garlic', 116, 200, 64)
  })
  await cut('dairy', (c) => {
    pouch(c, 224, FLOOR, 126, 188, { base: '#F7FBFF', deep: '#4AA3E8', ink: '#1769B5', name: 'MILK', pic: [['Glass of milk', 0, 0.34, 0.6]] })
    put(c, 'Bread', 96, 146, 148)
    put(c, 'Egg', 172, 188, 72)
    put(c, 'Butter', 78, 200, 70)
  })
  await cut('biscuits', (c) => {
    box(c, 236, FLOOR, 112, 176, { base: '#3C2415', deep: '#1B0E07', ink: '#F5C76B', name: 'CHOCO', pic: [['Cookie', 0, 0.32, 0.8]] })
    box(c, 94, FLOOR - 2, 122, 126, { base: '#FFD23C', deep: '#F0A400', ink: '#A3101A', name: 'BISCUITS', pic: [['Cookie', -0.18, 0.34, 0.5], ['Cookie', 0.2, 0.28, 0.5, 30]] })
    put(c, 'Croissant', 166, 196, 88)
  })
  await cut('dryfruits', (c) => {
    box(c, 214, FLOOR, 118, 182, { base: '#E21D25', deep: '#A80D16', name: 'FLAKES', pic: [['Bowl with spoon', 0, 0.3, 0.86]] })
    jar(c, 94, FLOOR, 104, 140, { base: '#C98A4B', deep: '#8A5320', label: '#FFFFFF', lid: '#2A2A2A', ink: '#5A3412', name: 'NUTS' })
    put(c, 'Peanuts', 164, 196, 78)
    put(c, 'Chestnut', 62, 204, 56)
  })
  await cut('meat', (c) => {
    put(c, 'Fish', 220, 96, 140)
    put(c, 'Poultry leg', 104, 128, 150)
    put(c, 'Cut of meat', 214, 176, 112)
    put(c, 'Shrimp', 128, 198, 72)
  })
  await cut('kitchen', (c) => {
    bottle(c, 82, FLOOR, 66, 194, { base: '#E8906A', cap: '#C2653C', capHigh: 0.14, deep: '#B4552D', neck: 0.6, shoulder: 0.12 })
    put(c, 'Pot of food', 208, 156, 158)
    put(c, 'Spoon', 268, 76, 94)
  })
  await cut('snacks', (c) => {
    pouch(c, 104, FLOOR - 4, 112, 158, { base: '#FF9A1F', deep: '#E35205', name: 'NAMKEEN', pic: [['Peanuts', 0, 0.32, 0.72]], turn: -5 })
    pouch(c, 212, FLOOR, 132, 192, { base: '#2A57C9', deep: '#122C7A', name: 'CHIPS', pic: [['Potato', 0, 0.32, 0.7]], plate: '#E0232E' })
    put(c, 'Popcorn', 140, 178, 96)
  })
  await cut('sweets', (c) => {
    box(c, 228, FLOOR, 112, 166, { base: '#6E2BA6', deep: '#3E1069', ink: '#FFE9A8', name: 'SILKY', pic: [['Chocolate bar', 0, 0.32, 0.86]] })
    put(c, 'Lollipop', 138, 78, 100)
    put(c, 'Doughnut', 92, 158, 132)
    put(c, 'Candy', 164, 202, 66)
  })
  await cut('drinks', (c) => {
    bottle(c, 92, FLOOR, 74, 204, { base: '#5B1A10', cap: '#E01E26', deep: '#2A0A06', label: '#E01E26', name: 'COLA' })
    box(c, 176, FLOOR, 84, 166, { base: '#FFC928', deep: '#F28A00', ink: '#B1420A', name: 'JUICE', pic: [['Tangerine', 0, 0.34, 0.8]] })
    put(c, 'Cup with straw', 256, 158, 132)
  })
  await cut('tea', (c) => {
    jar(c, 82, FLOOR, 98, 146, { base: '#6B3A1E', deep: '#35190A', label: '#C4161C', lid: '#7B1113', name: 'COFFEE' })
    box(c, 222, FLOOR, 118, 176, { base: '#1C8E48', deep: '#0C5A2B', ink: '#FFE27A', name: 'TEA', pic: [['Teacup without handle', 0, 0.32, 0.72]] })
    put(c, 'Hot beverage', 160, 196, 76)
  })
  await cut('instant', (c) => {
    pouch(c, 100, FLOOR - 4, 112, 156, { base: '#E32A24', deep: '#A30E12', ink: '#FFE24D', name: 'PASTA', pic: [['Spaghetti', 0, 0.32, 0.76]] })
    pouch(c, 212, FLOOR, 138, 178, { base: '#FFD927', deep: '#F4B400', ink: '#fff', name: 'NOODLES', pic: [['Steaming bowl', 0, 0.32, 0.72]], plate: '#D81F26' })
  })
  await cut('sauces', (c) => {
    bottle(c, 92, FLOOR, 82, 200, { base: '#E2231A', cap: '#2F9B3C', deep: '#A40F0F', label: '#FFFFFF', ink: '#C4161C', name: 'KETCHUP' })
    jar(c, 198, FLOOR, 104, 132, { base: '#8E1B3A', deep: '#5B0D22', label: '#FFF4DC', lid: '#D9A441', ink: '#8E1B3A', name: 'JAM' })
    put(c, 'Honey pot', 282, 180, 92)
    put(c, 'Tomato', 142, 206, 54)
  })
  await cut('icecream', (c) => {
    jar(c, 222, FLOOR, 148, 120, { base: '#FFF3DB', deep: '#F1CF93', lid: '#D8262D', lidHigh: 0.24, ink: '#8A4B10', name: 'VANILLA', round: 22 })
    put(c, 'Ice cream', 92, 112, 140)
    put(c, 'Soft ice cream', 222, 62, 108)
    put(c, 'Shaved ice', 78, 188, 84)
  })
  await cut('bath', (c) => {
    put(c, 'Toothbrush', 286, 122, 116)
    bottle(c, 230, FLOOR, 88, 188, { base: '#5BC0E8', cap: '#FFFFFF', deep: '#1E7FB8', label: '#FFFFFF', ink: '#1668A3', name: 'WASH', neck: 0.3 })
    put(c, 'Soap', 104, 102, 112)
    box(c, 106, FLOOR, 128, 72, { base: '#FF8FB1', deep: '#E04D7C', name: 'SOAP', side: 0.1, at: 0.48 })
  })
  await cut('hair', (c) => {
    bottle(c, 116, FLOOR, 86, 198, { base: '#8E3FBF', cap: '#4B1570', deep: '#5A1C86', label: '#F6E7FF', ink: '#5A1C86', name: 'SHAMPOO', neck: 0.34 })
    bottle(c, 216, FLOOR, 84, 166, { base: '#F2C14E', cap: '#8A5A0B', deep: '#C98A17', label: '#FFF8E3', ink: '#8A5A0B', name: 'HAIR OIL', neck: 0.4 })
  })
  await cut('skin', (c) => {
    put(c, 'Lotion bottle', 206, 124, 184)
    tube(c, 108, FLOOR, 86, 176, { base: '#FFE3A8', cap: '#E08A1E', deep: '#F6B64C', ink: '#8C4A05', name: 'CREAM' })
    put(c, 'Blossom', 156, 200, 58)
  })
  await cut('makeup', (c) => {
    put(c, 'Mirror', 212, 112, 158)
    put(c, 'Lipstick', 108, 126, 164)
    put(c, 'Nail polish', 178, 168, 112)
  })
  await cut('baby', (c) => {
    bottle(c, 244, FLOOR, 82, 178, { base: '#FFFFFF', cap: '#6CC5F0', deep: '#D7EEF9', label: '#BFE8FB', ink: '#2F86B8', name: 'BABY', neck: 0.5 })
    put(c, 'Teddy bear', 104, 130, 172)
    put(c, 'Baby bottle', 172, 190, 84)
  })
  await cut('pet', (c) => {
    pouch(c, 238, FLOOR, 126, 188, { base: '#FFC52E', deep: '#E58A00', ink: '#fff', name: 'PET FOOD', pic: [['Bone', 0, 0.32, 0.72]], plate: '#C4161C' })
    put(c, 'Dog face', 100, 146, 156)
    put(c, 'Bone', 128, 204, 66, { turn: -12 })
  })
  await cut('pharma', (c) => {
    bottle(c, 78, FLOOR, 82, 188, { base: '#6E2A17', cap: '#F4F4F4', deep: '#3B1208', label: '#FFFFFF', ink: '#B3261E', name: 'SYRUP', neck: 0.44 })
    box(c, 214, FLOOR, 128, 104, { base: '#FFFFFF', deep: '#CFE3EA', ink: '#0B7D9B', name: 'TABLETS', pic: [['Pill', 0, 0.36, 0.5]], side: 0.12 })
    put(c, 'Adhesive bandage', 256, 74, 96)
    put(c, 'Thermometer', 168, 78, 100)
  })
  await cut('home', (c) => {
    put(c, 'Potted plant', 224, 112, 186)
    put(c, 'Couch and lamp', 106, 142, 162)
    put(c, 'Candle', 184, 184, 84)
  })
  await cut('clean', (c) => {
    bottle(c, 100, FLOOR, 86, 186, { base: '#2C6BD6', cap: '#E8262C', deep: '#12367F', label: '#FFE24D', ink: '#12367F', name: 'CLEANER', neck: 0.34 })
    pouch(c, 206, FLOOR, 108, 164, { base: '#7B2FB5', deep: '#3F0F6B', ink: '#fff', name: 'WASH', pic: [['Bubbles', 0, 0.32, 0.72]], plate: '#F28A00' })
    put(c, 'Sponge', 262, 190, 92)
    put(c, 'Broom', 272, 92, 120)
  })
  await cut('gadgets', (c) => {
    put(c, 'Laptop', 206, 128, 178)
    put(c, 'Headphone', 104, 118, 150)
    put(c, 'Mobile phone', 178, 170, 104)
    put(c, 'Watch', 82, 194, 74)
  })
  await cut('toys', (c) => {
    put(c, 'Balloon', 232, 90, 142)
    put(c, 'Teddy bear', 114, 128, 170)
    put(c, 'Racing car', 222, 182, 122)
    put(c, 'Puzzle piece', 90, 202, 70)
  })
  await cut('books', (c) => {
    put(c, 'Books', 192, 132, 186)
    put(c, 'Crayon', 92, 152, 128)
    put(c, 'Pencil', 252, 172, 104)
  })
  await cut('gifts', (c) => {
    put(c, 'Bouquet', 218, 112, 180)
    put(c, 'Wrapped gift', 112, 148, 164)
    put(c, 'Ribbon', 206, 196, 74)
  })
  await cut('basket', (c) => {
    put(c, 'Baguette bread', 214, 76, 126)
    put(c, 'Leafy green', 126, 78, 118)
    put(c, 'Banana', 176, 82, 94)
    const front = new Path2D('M-92 -128H92L82 -10Q81 0 71 0H-71Q-81 0 -82 -10Z')
    pack(c, 168, FLOOR, 0, front, '#F8CA46', () => {
      c.fillStyle = shade(c, ['#FFDE72', '#EDB51E'], [0, -128, 0, 0])
      c.fillRect(-100, -130, 200, 130)
      words(c, '∞', 0, -62, { fill: '#1F1F1F', size: 92, weight: 700 })
      gloss(c, 184, 130)
    })
    put(c, 'Glass of milk', 72, 178, 92)
    put(c, 'Red apple', 262, 188, 84)
  })

  /* ---------- Christmas, on the "All" tab ---------- */

  // One fold is 60 wide and one bow hangs from it, so the ends meet and the picture can repeat.


  /* ---------- The other tabs ---------- */

  /** The top of a tab: 1080 wide, as high as the header on a tall phone. */
  const top = (name, paint) => save(`top-${name}`, 1080, 760, paint, 'webp', 0.82)
  await top('winter', (c) => {
    c.fillStyle = shade(c, [[0, '#C8ECFB'], [0.1, '#B2E0F3'], [0.32, '#74BDD8'], [1, '#74BDD8']], [0, 0, 0, 760])
    c.fillRect(0, 0, 1080, 760)
    c.filter = 'blur(26px)'
    c.fillStyle = 'rgba(255,255,255,.75)'
    for (const [x, y, w, h] of [[880, 26, 240, 46], [1010, 104, 170, 40], [640, 10, 190, 34], [250, 6, 260, 30], [960, 176, 150, 26]]) c.beginPath(), c.ellipse(x, y, w, h, -0.12, 0, 7), c.fill()
    c.filter = 'none'
    c.strokeStyle = 'rgba(255,255,255,.9)'
    c.lineWidth = 3
    c.stroke(new Path2D('M872 92q12 -12 24 2q12 -14 24 -4M950 134q8 -8 16 1q8 -9 16 -3'))
  })
  await top('gifting', (c) => {
    c.fillStyle = shade(c, ['#F8DC9F', '#FCE9C2', '#FEF4E0', '#FEF9F0'], [0, 0, 0, 700])
    c.fillRect(0, 0, 1080, 760)
    for (const [x, y, r, a] of [[840, 80, 74, 0.55], [980, 40, 30, 0.6], [1000, 210, 42, 0.5], [740, 130, 24, 0.6], [930, 170, 20, 0.7], [700, 40, 18, 0.6], [560, 110, 14, 0.5], [1050, 130, 22, 0.6]]) star(c, x, y, r, `rgba(255,255,255,${a})`)
  })
  await top('decor', (c) => {
    c.fillStyle = shade(c, ['#DFC1AE', '#EED7BF', '#F9E5C9', '#FAE6C9'], [0, 0, 0, 620])
    c.fillRect(0, 0, 1080, 760)
    c.filter = 'blur(9px)'
    c.strokeStyle = 'rgba(176,120,84,.2)'
    // The shadow of a palm leaf that falls in from the right.
    const leaf = (x, y, turn, long) => {
      c.save()
      c.translate(x, y)
      c.rotate(turn)
      for (let i = 0; i < 11; i++) {
        c.lineWidth = 24 - i * 1.4
        for (const side of [-1, 1]) {
          c.beginPath()
          c.moveTo(-i * 46, 0)
          c.quadraticCurveTo(-i * 46 - long * 0.5, side * long * 0.35, -i * 46 - long * 0.8, side * (long - i * 9))
          c.stroke()
        }
      }
      c.restore()
    }
    leaf(1130, 90, -0.35, 230)
    leaf(1150, 560, 0.5, 200)
  })
  await top('imported', (c) => {
    c.fillStyle = shade(c, ['#F1E6DD', '#EDE1D5', '#E9DFD3'], [0, 0, 0, 760])
    c.fillRect(0, 0, 1080, 760)
    c.lineWidth = 2
    for (let i = 0; i < 26; i++) {
      c.strokeStyle = `rgba(255,255,255,${0.55 - i * 0.015})`
      c.stroke(new Path2D(`M-20 ${20 + i * 13}C220 ${-60 + i * 20} 420 ${120 + i * 11} 700 ${10 + i * 15}S980 ${-40 + i * 24} 1110 ${60 + i * 16}`))
    }
  })

  const pine = (c, x, y, size, alpha = 1) => put(c, 'Evergreen tree', x, y, size, { alpha, shadow: 0.1 })
  const snow = (c, wide, high, count, low = 0) => {
    for (let i = 0; i < count; i++) {
      c.fillStyle = `rgba(255,255,255,${0.35 + ((i * 37) % 50) / 100})`
      c.beginPath()
      c.arc((i * 193) % wide, low + ((i * 71) % high), 1.6 + (i % 4), 0, 7)
      c.fill()
    }
  }
  // The banners of the page "All". The words are in them.
  const banner = (name, [small, first, second, pill], colors, [ink, light, gold], paint) =>
    save(`banner-${name}`, 1080, 492, (c) => {
      c.fillStyle = shade(c, colors, [0, 0, 1080, 492])
      c.fillRect(0, 0, 1080, 492)
      c.fillStyle = 'rgba(255,255,255,.12)'
      for (const [x, y, r] of [[830, 250, 300], [830, 250, 215], [40, 480, 170]]) {
        c.beginPath()
        c.arc(x, y, r, 0, 7)
        c.fill()
      }
      paint(c)
      words(c, small, 56, 98, { align: 'left', fill: light, size: 34, weight: 600 })
      words(c, first, 52, 180, { align: 'left', max: 500, size: 104 })
      words(c, second, 52, 278, { align: 'left', fill: gold, max: 500, size: 92 })
      c.fillStyle = '#FFFFFF'
      c.beginPath()
      c.roundRect(54, 350, 430, 62, 31)
      c.fill()
      words(c, pill, 269, 382, { fill: ink, max: 380, size: 28, weight: 700 })
    })
  await banner('hero', ['Good food starts here', 'FRESH', 'GROCERIES', 'Fruits, dairy, snacks and more'], ['#04705F', '#029481', '#19B79F'], ['#04705F', '#D4F7EE', '#FFD75A'], (c) => {
    put(c, 'Baguette bread', 905, 150, 210)
    put(c, 'Leafy green', 745, 150, 220)
    put(c, 'Carrot', 830, 140, 180, { turn: -30 })
    pack(c, 830, 456, 0, new Path2D('M-150 -262H150V-14Q150 0 136 0H-136Q-150 0 -150 -14Z'), '#F2C230', () => {
      c.fillStyle = shade(c, ['#F9D24E', '#E5AE18'], [0, -262, 0, 0])
      c.fillRect(-160, -270, 320, 280)
      c.fillStyle = 'rgba(0,0,0,.08)'
      c.fill(new Path2D('M150 -262L100 -214V0H150Z'))
      words(c, 'infinity', -8, -134, { fill: '#1F1F1F', size: 62 })
    })
    bottle(c, 640, 456, 76, 226, { base: '#DCEBF4', cap: '#F8CB48', deep: '#B4D2E3', label: '#04705F', name: 'WATER' })
    box(c, 1016, 456, 96, 200, { base: '#F6F4EC', deep: '#CFCBB9', ink: '#3E8E2F', name: 'MILK', pic: [['Glass of milk', 0, 0.34, 0.6]] })
    put(c, 'Green apple', 716, 408, 116)
    put(c, 'Tomato', 940, 416, 100)
  })
  await banner('treats', ['Something sweet for everyone', 'TREATS &', 'SNACKS', 'Chocolates, biscuits and sweets'], ['#D92B6A', '#F0528B', '#FF86AE'], ['#B81E57', '#FFE3EC', '#FFE27A'], (c) => {
    put(c, 'Lollipop', 960, 130, 190)
    put(c, 'Shortcake', 790, 140, 190)
    put(c, 'Chocolate bar', 690, 290, 210, { turn: -8 })
    put(c, 'Doughnut', 860, 310, 230)
    put(c, 'Cookie', 1000, 330, 150)
    put(c, 'Candy', 770, 418, 104)
  })
  await banner('kitchen', ['All in one order', 'STOCK UP', 'KITCHEN', 'Staples, dairy and drinks'], ['#F08A1C', '#F9A825', '#FFC64D'], ['#A85400', '#FFF3DA', '#7A2E00'], (c) => {
    put(c, 'Sheaf of rice', 960, 150, 210)
    put(c, 'Bread', 770, 170, 200)
    bottle(c, 650, 456, 84, 250, { base: '#F6C945', cap: '#2F9B3C', deep: '#D99A12', label: '#FFFFFF', ink: '#2F7A32', name: 'OIL' })
    box(c, 1000, 456, 120, 214, { base: '#FFFFFF', deep: '#D8D2C4', ink: '#A85400', name: 'ATTA', pic: [['Sheaf of rice', 0, 0.36, 0.6]] })
    put(c, 'Cheese wedge', 866, 360, 180)
    put(c, 'Egg', 752, 400, 120)
  })
  await save('again', 760, 420, (c) => {
    c.fillStyle = '#ECEAE2'
    const cloud = (x, y, k) => (c.beginPath(), c.arc(x, y, 26 * k, Math.PI, 0), c.arc(x + 40 * k, y - 12 * k, 34 * k, Math.PI, 0), c.arc(x + 84 * k, y, 24 * k, Math.PI, 0), c.fill())
    cloud(20, 92, 1)
    cloud(596, 150, 1.05)
    put(c, 'Baguette bread', 438, 104, 178)
    put(c, 'Leafy green', 298, 104, 180)
    put(c, 'Carrot', 372, 96, 146, { turn: -30 })
    const front = new Path2D('M-128 -232H128V-12Q128 0 116 0H-116Q-128 0 -128 -12Z')
    pack(c, 368, 396, 0, front, '#F2C230', () => {
      c.fillStyle = shade(c, ['#F9D24E', '#E5AE18'], [0, -232, 0, 0])
      c.fillRect(-140, -240, 280, 250)
      c.fillStyle = 'rgba(0,0,0,.08)'
      c.fill(new Path2D('M128 -232L84 -190V0H128Z'))
      words(c, 'infinity', -8, -118, { fill: '#1F1F1F', size: 54 })
    })
    bottle(c, 172, 396, 74, 230, { base: '#DCEBF4', cap: '#35A853', deep: '#B4D2E3', label: '#1E9E4A', name: 'WATER' })
    bottle(c, 104, 396, 72, 158, { base: '#E8463C', cap: '#F4F4F4', deep: '#B9231C', label: '#F7E9CF', ink: '#B9231C', name: 'SAUCE', neck: 0.46 })
    box(c, 560, 396, 92, 184, { base: '#F6F4EC', deep: '#CFCBB9', ink: '#3E8E2F', name: 'MILK', pic: [['Glass of milk', 0, 0.34, 0.6]] })
    put(c, 'Green apple', 470, 350, 122)
  })
}

/** The icon of Phosphor (regular, MIT) for each kind of category and each way to pay: https://phosphoricons.com */
export const tabIcons = {
  all: 'shopping-bag',
  atta: 'grains',
  basket: 'basket',
  beauty: 'hand-soap',
  clean: 'spray-bottle',
  dairy: 'cheese',
  decor: 'lamp',
  drinks: 'coffee',
  electronics: 'headphones',
  gifting: 'gift',
  imported: 'globe-hemisphere-east',
  kids: 'baby',
  oil: 'cooking-pot',
  'pay-cash': 'money',
  'pay-online': 'credit-card',
  'pay-wallet': 'wallet',
  pet: 'paw-print',
  pharmacy: 'first-aid-kit',
  snacks: 'cookie',
  sweets: 'cake',
  veg: 'carrot',
  winter: 'snowflake',
}
