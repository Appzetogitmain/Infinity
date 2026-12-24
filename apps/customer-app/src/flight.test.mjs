import assert from 'node:assert/strict'
import { test } from 'node:test'
import { flight } from './flight.ts'

test('the pin draws an S, stays on the screen and lands on its place', () => {
  for (const [width, height] of [[320, 568], [360, 800], [430, 932]]) {
    const to = { x: 29 - width / 2, y: 60 - height * 0.47 }
    const path = Array.from({ length: 101 }, (_, i) => flight(i / 100, to, width))
    for (const { x, y } of path) {
      assert.ok(Math.abs(x) <= width / 2 - 24, `${width}: ${x} is over the side`)
      assert.ok(y >= to.y - 24 && y < height * 0.4, `${width}: ${y} is over the top or bottom`)
    }
    // Left, right, left: two turns, the first low on the left and the second high on the right.
    const turns = path.filter(
      ({ x }, i) => i > 0 && i < 100 && (x - path[i - 1].x) * (path[i + 1].x - x) < 0
    )
    assert.equal(turns.length, 2)
    assert.ok(turns[0].x < -width * 0.2 && turns[1].x > 0)
    assert.ok(turns[1].y < to.y / 2 && turns[0].y > to.y / 4)
    assert.ok(Math.hypot(path[0].x, path[0].y) < 1e-9)
    assert.ok(Math.hypot(path[100].x - to.x, path[100].y - to.y) < 1e-9)
  }
})
