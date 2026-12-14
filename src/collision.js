import {bridges, clamp, ground} from './route.js'
import {step} from './physics.js'

// A capsule approximated with five overlapping discs. The outer pair covers
// the bumpers, the inner three keep the doors from snagging a post.
const samples = [1.72, -1.72, .86, -.86, 0], radius = .98
const edgeX = 1030, edgeZ = 1250

export function obstacles(forest, verge) {
  const rocks = verge.bounds
  let trees = [], cx = Infinity, cz = Infinity

  return function collide(p, dt) {
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw)
    const h = Math.min(dt, 1 / 30)
    // Let the suspension shove the body a short way off a solid head-on
    // contact, separately from the wheels and the gearbox's travel direction.
    const damping = Math.exp(-12 * h)
    p.kickX = (p.kickX || 0) * damping
    p.kickZ = (p.kickZ || 0) * damping
    p.x += h * p.kickX
    p.z += h * p.kickZ
    if ((p.x - cx) ** 2 + (p.z - cz) ** 2 > 16) {
      cx = p.x
      cz = p.z
      trees = forest.nearby(cx, cz, 10)
    }
    let power = 0, moved = false, nearDeck = false
    // At top speed the bumper can advance 1.18 m in one 60 Hz step.
    // Allow the full travelled distance even when the physics is stepped manually.
    let reach = .12 + Math.min(h, 1 / 60) * Math.hypot(p.vx, p.vz)

    function separate(a, nx, nz, depth) {
      const correction = Math.min(reach, depth + .0003)
      reach -= correction
      p.x += nx * correction
      p.z += nz * correction
      moved = true
      const lever = a * (nx * c + nz * s)
      const inward = -(p.vx * nx + p.vz * nz)
      const closing = inward - lever * p.yawV
      if (closing <= 0 && inward <= 0) return
      // Remove only the closing component, so the driver can slide along a
      // barrier and turn away. A glancing bumper hit also turns the nose.
      const normal = Math.max(inward, 0)
      const friction = 1 - clamp(normal * .011, 0, .27)
      p.vx = (p.vx + normal * nx) * friction
      p.vz = (p.vz + normal * nz) * friction
      const spin = lever * p.yawV < 0 ? p.yawV * .45 : p.yawV
      p.yawV = clamp(spin + clamp(lever * closing * .13, -.68, .68), -1.45, 1.45)
      const strength = Math.max(inward, closing)
      if (strength > power) {
        power = strength
        if (power > 1) {
          const bounce = Math.min(2.7, power * .17)
          p.kickX = nx * bounce
          p.kickZ = nz * bounce
        }
      }
    }

    function circle(a, x, z, r) {
      const dx = p.x + s * a - x, dz = p.z - c * a - z
      const distance2 = dx * dx + dz * dz
      if (distance2 >= (radius + r) ** 2) return
      const d = Math.sqrt(distance2)
      if (d > 1e-6) separate(a, dx / d, dz / d, radius + r - d)
      else separate(a, -s * Math.sign(a || 1), c * Math.sign(a || 1), radius + r)
    }

    for (const a of samples) {
      const x = p.x + s * a, z = p.z - c * a
      if (Math.abs(x) > edgeX - radius) separate(a, -Math.sign(x), 0, Math.abs(x) + radius - edgeX)
      if (Math.abs(z) > edgeZ - radius) separate(a, 0, -Math.sign(z), Math.abs(z) + radius - edgeZ)
      for (const b of bridges) {
        if (Math.abs(x - b.x) > 5 || Math.abs(z - b.z) > b.h + 1.3) continue
        // Closest point on the rail segment, including its rounded ends.
        const railX = b.x + (x < b.x ? -3.64 : 3.64)
        circle(a, railX, clamp(z, b.z - b.h, b.z + b.h), .116)
        nearDeck = true
      }
      for (const t of trees) circle(a, t.x, t.z, t.r)
      for (const b of rocks) circle(a, b.x, b.z, b.r)
    }
    if (!moved) return false
    p.speed = p.vx * s - p.vz * c
    p.lateral = p.vx * c + p.vz * s
    // A tyre that sampled the riverbed just before rail resolution must
    // return to the deck before the camera and the wheels read its height.
    if (nearDeck && Math.abs(ground(p.x, p.z).height - p.roadY) > .24) step(p, {}, ground, 0)
    if (power < .85 || p.time < (p.hitUntil || 0)) return false
    p.hitUntil = p.time + .24
    p.impact = clamp(power / 15, .12, 1)
    p.drifting = p.injecting = false
    p.drift = p.boost = 0
    return true
  }
}
