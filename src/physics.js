// Metres, seconds, radians. Positive yaw turns from -Z toward +X. Positive
// roll lowers the left sill. World velocity is authoritative for collisions.
// Adapted from UltraDrive's vehicle rig, arcade assists and digital controls
// (ultranew/reference-study/index-DDXprIza.js) and native/nitro-build.mjs.
export const STEP = 1 / 120
const G = 9.81, RAD = Math.PI / 180
// Measured contact patches of the supplied Escalade, relative to body origin.
const mass = 2720, track = 1.724, radius = .4185
const front = 1.7016, rear = 1.3654, wheelbase = front + rear
const lock = 34 * RAD, finalDrive = 3.23
const ratios = [0, 4.56, 2.97, 2.08, 1.69, 1.27, 1, .85, .65]
const shiftTime = .14
const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x))
const approach = (a, b, delta) => a + clamp(b - a, -delta, delta)
const follow = (a, b, hz, h) => a - (b - a) * Math.expm1(-hz * h)

export function player(x = 0, z = 0, yaw = 0) {
  return {
    x, z, yaw, y: 0, vx: 0, vz: 0, speed: 0, lateral: 0, yawV: 0,
    pitch: 0, roll: 0, pitchV: 0, rollV: 0, heaveV: 0,
    roadY: 0, roadPitch: 0, roadRoll: 0, heights: [0, 0, 0, 0], suspension: [0, 0, 0, 0],
    grip: 1, frontGrip: 1, rearGrip: 1, grounded: false,
    accel: 0, lateralAcc: 0, steer: 0, steerL: 0, steerR: 0, steerInput: 0, gas: 0, pedal: 0,
    throttle: 0, brake: 0, hand: 0, rpm: 750, gear: 1, shift: 0, nextGear: 1,
    reverseTimer: 0, wheelSpin: 0, frontSpin: 0, rearSpin: 0, slip: 0,
    drifting: false, driftAngle: 0, drift: 0, driftDir: 0, driftTime: 0,
    driftClose: 0, driftFlip: 0, driftDistance: 0, regain: 1,
    time: 0, distance: 0, impact: 0, kickX: 0, kickZ: 0, hitUntil: 0, nitro: 1, boost: 0, injecting: false
  }
}

export function setVelocity(p, forward, lateral = 0) {
  const s = Math.sin(p.yaw), c = Math.cos(p.yaw)
  p.speed = forward
  p.lateral = lateral
  p.vx = forward * s + lateral * c
  p.vz = lateral * s - forward * c
}

// Sample each tyre, not just the road centre. Heights ordered FL, FR, RL, RR.
// Copy out immediately so a terrain sampler can reuse its return object.
function contact(p, ground) {
  const s = Math.sin(p.yaw), c = Math.cos(p.yaw)
  let gf = 0, gr = 0
  for (let i = 0; i < 4; i++) {
    const ahead = i < 2 ? front : -rear
    const right = i % 2 ? .5 * track : -.5 * track
    const hit = ground(p.x + s * ahead + c * right, p.z - c * ahead + s * right)
    p.heights[i] = hit.height
    if (i < 2) gf += hit.grip
    else gr += hit.grip
  }
  p.frontGrip = gf * .5
  p.rearGrip = gr * .5
  p.grip = (gf + gr) * .25
  const [fl, fr, rl, rr] = p.heights
  p.roadY = ((fl + fr) * rear + (rl + rr) * front) / (2 * wheelbase)
  p.roadPitch = Math.atan((fl + fr - rl - rr) / (2 * wheelbase))
  p.roadRoll = Math.atan((fr + rr - fl - rl) / (2 * track))
}

// Intersect the four local vertical hub axes with the tyre-radius offset
// contact planes. Retreat the loaded wheels into the arches as the body leans.
function hubs(p) {
  const cp = Math.cos(p.pitch), sp = Math.sin(p.pitch)
  const cr = Math.cos(p.roll), sr = Math.sin(p.roll)
  const tx = Math.tan(p.roadRoll), tz = Math.tan(p.roadPitch)
  const lift = radius * Math.sqrt(1 + tx * tx + tz * tz)
  const scale = Math.max(.25, cp * cr + tx * sr + tz * sp * cr)
  for (let i = 0; i < 4; i++) {
    const x = i % 2 ? .5 * track : -.5 * track
    const z = i < 2 ? -front : rear
    const sill = p.y + cp * sr * x - sp * z
    const ground = p.heights[i] + tx * (cr - 1) * x - tz * (sp * sr * x + (cp - 1) * z)
    p.suspension[i] = clamp((ground + lift - sill) / scale - radius, -.145, .125)
  }
}

function suspend(p, h, lastY) {
  if (!h) {
    p.y = p.roadY
    p.pitch = p.roadPitch
    p.roll = p.roadRoll
    p.pitchV = p.rollV = p.heaveV = 0
    p.grounded = true
    hubs(p)
    return
  }
  // Distance-based corrugations. No engine or camera shake at a standstill.
  const d = p.distance, rough = (.0035 + .034 * (1 - p.grip)) * clamp(Math.abs(p.speed) / 5)
  const heave = rough * (Math.sin(d * 1.59) + .38 * Math.sin(d * 4.59))
  const pitch = p.roadPitch + clamp(p.accel * .0052, -.06, .041) + .35 * rough * Math.sin(d * .92)
  const roll = p.roadRoll + clamp(p.lateralAcc * .0071, -.082, .082) + .31 * rough * Math.sin(d * 1.3)
  // Damped sprung mass with faster compression than rebound and bump stops.
  const roadV = clamp((p.roadY - lastY) / h, -26, 26)
  const damping = p.heaveV > roadV ? 15 : 11
  p.heaveV += ((lastY + heave - p.y) * 134 + damping * (roadV - p.heaveV)) * h
  p.pitchV += ((pitch - p.pitch) * 106 - 12.4 * p.pitchV) * h
  p.rollV += ((roll - p.roll) * 82 - 10.2 * p.rollV) * h
  p.y = clamp(p.y + p.heaveV * h, p.roadY - .09, p.roadY + .125)
  p.pitch = clamp(p.pitch + p.pitchV * h, p.roadPitch - .08, p.roadPitch + .08)
  p.roll = clamp(p.roll + p.rollV * h, p.roadRoll - .11, p.roadRoll + .11)
  hubs(p)
}

function controls(p, keys, h) {
  const n = keys.nitro > .5 && p.gear > 0 && !(keys.brake > 0 || keys.hand > 0) ? 1 : 0
  const target = clamp(keys.steer || 0, -1, 1)
  const speed = clamp(Math.abs(p.speed) / 38)
  const press = 4.6 - 1.8 * speed, release = 6.5 - 1.5 * speed
  const rate = !target ? release : press + (p.steerInput * target < 0 ? release : 0)
  p.steerInput = approach(p.steerInput, target, (keys.analog ? 9 : rate) * h)
  const gas = clamp(Math.max(keys.throttle || 0, n))
  p.gas = approach(p.gas, gas, (gas ? 5 : 9) * h)
  p.pedal = approach(p.pedal, clamp(keys.brake || 0), 12 * h)
  p.hand = approach(p.hand, clamp(keys.hand || 0), 20 * h)
}

function shift(p, gear) {
  p.nextGear = gear
  p.shift = shiftTime
}

// Brake to a stop, hold to back up. Brief taps never change direction.
function transmission(p, v, h) {
  if (p.shift > 0) {
    p.shift = Math.max(0, p.shift - h)
    if (p.shift <= shiftTime / 2) p.gear = p.nextGear
  }
  const reverse = p.gear < 0
  p.throttle = reverse ? p.pedal : p.gas
  p.brake = reverse ? p.gas : p.pedal
  const changing = !p.shift && p.brake > .1 && p.throttle < .05 && p.hand < .1
  p.reverseTimer = changing && v < (reverse ? .6 : .35) ? p.reverseTimer + h : 0
  if (p.reverseTimer > (reverse ? .18 : .3)) {
    shift(p, reverse ? 1 : -1)
    p.reverseTimer = 0
  }
  const ratio = (reverse ? 3.65 : ratios[p.gear]) * finalDrive
  const coupled = v / radius * ratio * (30 / Math.PI)
  if (!p.shift && !reverse) {
    const up = p.throttle < .05 ? 5950 : 2900 + 3050 * clamp(p.throttle * 1.25)
    const down = p.throttle < .05 ? 1390 : 1080 + 1860 * clamp((p.throttle - .6) / .4)
    const lower = coupled * ratios[p.gear - 1] / ratios[p.gear]
    if (coupled > up && p.gear < ratios.length - 1 && p.brake < .05) shift(p, p.gear + 1)
    else if (p.gear > 1 && coupled < down && lower < 5400) shift(p, p.gear - 1)
  }
  const target = Math.max(750 + 1660 * p.throttle, coupled)
  p.rpm = follow(p.rpm, Math.min(6300, target), p.shift ? 21 : 14, h)
  return ratio
}

function nitrous(p, keys, h) {
  const command = keys.nitro > .5
  const active = command && p.gear > 0 && p.nitro > 0 && p.brake < .1 && p.hand < .1 &&
    !(keys.brake > 0 || keys.hand > 0) && p.time >= p.hitUntil
  p.injecting = active
  p.boost = follow(p.boost, active ? 1 : 0, active ? 12 : 9, h)
  if (active) {
    const burn = Math.min(p.nitro, .22 * h)
    p.nitro -= burn
    return 5.5 * p.boost * clamp((71 - p.speed) / 15) * (burn / (.22 * h))
  }
  if (!command && p.brake <= .1 && p.gear > 0) {
    const slide = p.drifting && Math.abs(p.driftAngle) > .1 && p.speed > 8.33
    const acceleration = p.accel > .35 ? p.throttle * .85 : 0
    const cruise = .7 * clamp((p.speed * 3.6 - 90) / 75)
    p.nitro = Math.min(1, p.nitro + .07 * h * Math.max(slide ? 1.4 : 0, acceleration, cruise))
  }
  return 0
}

function drive(p, keys, v, h) {
  const ratio = transmission(p, v, h)
  const reverse = p.gear < 0
  const torque = clamp(623 - .000018 * (p.rpm - 3990) ** 2, 335, 623)
  const propulsive = torque * ratio * .9 / (mass * radius)
  const limit = reverse ? clamp((16 - v) / 4) : clamp((59 - v) / 6)
  const gas = p.throttle * (1 - p.brake) * (p.shift > 0 ? .12 : 1)
  const drive = gas * limit * (propulsive + .85 * clamp(1 - v / 56))
  const peak = G * p.grip
  const boost = nitrous(p, keys, h)
  const handCut = p.drifting ? .44 : 1
  const push = Math.min(peak, drive * (1 - handCut * p.hand)) + boost
  const brake = Math.min(peak * 1.07, 11.8 * p.brake + 5.6 * p.hand * handCut)
  const drag = .14 + .5 * 1.225 * 1.23 / mass * v * v + (1 - p.grip) * (1.2 + .085 * v)
  const coast = (1 - gas) * clamp(v / 4) * (.8 + .00012 * p.rpm)
  const scrub = p.drifting ? 6 * Math.abs(Math.sin(p.driftAngle)) : .016 * Math.abs(p.lateralAcc)
  const incline = (reverse ? 1 : -1) * G * Math.sin(p.roadPitch)
  const force = push - brake - drag - coast - scrub + incline * clamp(v / 2 + gas)
  return clamp(v + force * h, 0, reverse ? 17 : 71)
}

function updateDrift(p, v, slip, h) {
  const u = p.steerInput, hand = p.hand > .5
  if (p.drifting) {
    p.driftTime += h
    p.driftFlip = -u * p.driftDir > .85 && p.throttle > .5 ? p.driftFlip + h : 0
    if (p.driftFlip >= .22) {
      p.driftDir *= -1
      p.driftTime = p.driftFlip = p.driftClose = 0
    }
    const closing = !hand && p.driftTime > .5 && Math.abs(slip) < 10 * RAD
    p.driftClose = closing ? p.driftClose + h : 0
    if (v < 6 || p.speed <= 0 || p.driftClose >= .15) p.drifting = false
  } else if (hand && p.speed > 10 && (Math.abs(u) > .15 || Math.abs(slip) > .1)) {
    p.drifting = true
    p.driftDir = Math.sign(Math.abs(u) > .15 ? u : slip)
    p.driftTime = p.driftFlip = p.driftClose = 0
    p.yawV += .64 * p.driftDir
  }
  p.regain = p.drifting ? 0 : approach(p.regain, 1, h / .55)
}

function steering(p, v, h, lateral) {
  const margin = (5.5 - 4.7 * clamp((v - 20) / 25)) * RAD
  const limit = Math.min(lock, .9 * G * wheelbase / Math.max(v * v, 1) + margin)
  const frontSlip = Math.atan2(lateral + front * p.yawV, Math.max(v, .5))
  const rearSlip = Math.atan2(lateral - rear * p.yawV, Math.max(v, .5))
  const assist = .8 * frontSlip * clamp((Math.abs(rearSlip) - .06) / .18)
  const normal = limit * p.steerInput + assist * clamp((p.speed - 2) / 4)
  const catchWheel = -.85 * p.driftAngle + .2 * lock * p.steerInput
  const target = p.drifting ? catchWheel : normal
  p.steer = approach(p.steer, clamp(target, -lock, lock), 4.8 * h)
  // Partial Ackermann geometry, including negative lock and countersteer.
  const tangent = Math.tan(p.steer)
  const delta = tangent * track / (2 * wheelbase)
  p.steerL = p.steer + .85 * (Math.atan(tangent / (1 + delta)) - p.steer)
  p.steerR = p.steer + .85 * (Math.atan(tangent / (1 - delta)) - p.steer)
}

// Two-axle model with combined traction/braking grip, load transfer and
// speed-dependent yaw assist. At parking speeds use a non-slip bicycle.
function corner(p, v, slip, h) {
  const u = p.steerInput, reverse = p.gear < 0
  const sign = reverse ? -1 : 1, speed = Math.max(v, 1)
  const limit = p.grip * G
  const kinematic = sign * v * Math.tan(p.steer) / wheelbase
  const parkYaw = clamp(kinematic, -limit / speed, limit / speed)
  const dynamic = reverse ? 0 : clamp((v - 4.5) / 5)
  const assist = clamp((v - 8) / 12) * p.regain
  const wt = clamp(rear / wheelbase - .019 * p.accel, .34, .72)
  const lateral = -v * Math.sin(slip)
  const steerF = p.steer - Math.atan2(lateral + front * p.yawV, speed)
  const steerR = -Math.atan2(lateral - rear * p.yawV, speed)
  const combined = Math.sqrt(1 - .73 * clamp(Math.abs(p.accel) / limit) ** 2)
  const af = G * wt * p.frontGrip * Math.sin(1.36 * Math.atan(18 * steerF)) * combined
  const ar = G * (1 - wt) * p.rearGrip * Math.sin(1.32 * Math.atan(19 * steerR)) * combined
  const desired = u * Math.min(v * Math.tan(lock) / wheelbase, limit * 1.04 / speed)
  // ESC is suspended during handbrake turns. Otherwise it trims oversteer
  // above the rear slip deadband, particularly on high-speed throttle lifts.
  const excess = Math.sign(slip) * Math.max(0, Math.abs(slip) - 3.5 * RAD)
  const correction = 7 * (desired - p.yawV - 2.5 * excess * (1 - p.hand))
  const moment = (front * af - rear * ar) / 2.53 + assist * clamp(correction, -6, 6)
  const yaw = p.yawV + moment * h
  const parked = follow(p.yawV, parkYaw, 17, h)
  p.yawV = parked + dynamic * (yaw - parked)
  const align = assist * clamp(-4.5 * lateral, -1.3 * G, 1.3 * G)
  const lateralForce = af + ar + align - Math.sin(p.roadRoll) * G
  const curve = clamp(lateralForce, -limit * 1.12, limit * 1.12) / speed
  const velocitySlip = slip + (p.yawV - curve) * h
  const parkSlip = follow(slip, Math.atan(-sign * p.yawV * rear / speed), 15, h)
  return parkSlip + dynamic * (velocitySlip - parkSlip)
}

// During a slide, curve the velocity vector independently of the chassis.
// This lets the rear swing out without rotating the entire trajectory.
function slide(p, v, slip, h) {
  const along = p.steerInput * p.driftDir
  const hand = p.hand > .5, steer = clamp(along), counter = clamp(-along)
  const grip = hand ? 1 : steer
  const power = hand ? 1 : p.throttle * steer
  const theta = (6 + 18 * power) * grip + 13 * steer
  const target = p.driftDir * RAD * (theta * (1 - counter) + (hand ? 8 : 0))
  const side = .19 + (.44 + .32 * p.throttle + .3 * steer) * grip * (1 - counter)
  const turn = p.driftDir * G * side * p.grip / Math.max(v, 10)
  p.yawV += clamp(26 * (target - slip) + 8 * (turn - p.yawV), -12, 12) * h
  return slip + (p.yawV - turn) * h
}

function move(p, speed, slip, h) {
  const v = Math.abs(speed)
  const beta = p.drifting ? slide(p, v, slip, h) : corner(p, v, slip, h)
  const angle = v > .05 ? clamp(beta, -1.16, 1.16) : 0
  const lateral = speed * (p.yawV + (slip - angle) / h)
  p.lateralAcc = follow(p.lateralAcc, clamp(lateral, -14, 14), 14, h)
  if (v <= .05) p.yawV = 0
  p.yaw += p.yawV * h
  setVelocity(p, speed * Math.cos(angle), -speed * Math.sin(angle))
  p.x += p.vx * h
  p.z += p.vz * h
  p.distance += v * h
  p.driftAngle = angle
  p.drift = p.drifting ? clamp((Math.abs(angle) - .055) / .45) : 0
  p.driftDistance = p.drift > 0 ? p.driftDistance + v * h : 0
  const scrub = Math.abs(p.lateralAcc) / (G * p.grip)
  const skid = Math.max(p.drift, p.hand, clamp((scrub - .86) * 3), p.brake * .14)
  p.slip = follow(p.slip, skid * clamp(v / 6), 13, h)
  const spin = h / radius
  p.wheelSpin += speed * spin
  p.frontSpin += (p.speed * Math.cos(p.steer) + (p.lateral + front * p.yawV) * Math.sin(p.steer)) * spin
  p.rearSpin += p.speed * (1 - p.hand) * spin
}

export function step(p, keys, ground, h = STEP) {
  if (!p.grounded || !h) {
    contact(p, ground)
    suspend(p, 0)
    if (!h) return p
  }
  const s = Math.sin(p.yaw), c = Math.cos(p.yaw)
  p.speed = p.vx * s - p.vz * c
  p.lateral = p.vx * c + p.vz * s
  const old = Math.hypot(p.vx, p.vz)
  const slip = old > .05 ? Math.atan2(-p.lateral * Math.sign(p.speed), Math.abs(p.speed)) : 0
  controls(p, keys, h)
  updateDrift(p, old, slip, h)
  steering(p, old, h, p.lateral)
  const v = drive(p, keys, old, h)
  const direction = p.gear < 0 ? -1 : 1
  p.accel = follow(p.accel, direction * (v - old) / h, 14, h)
  move(p, direction * v, slip, h)
  const lastY = p.roadY
  contact(p, ground)
  suspend(p, h, lastY)
  p.time += h
  p.impact *= Math.exp(-7 * h)
  return p
}
