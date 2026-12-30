import * as THREE from 'three'
import file from './bot.bin?url'
import { bytes } from '../core/bytes'
import { GRASP, STAND, type Bot, type World } from './world'

/** Made in Blender by tools/blender/bot.py, which explains the file and has the same two leg lengths. */
export type Part = 'body' | 'belt' | 'thigh' | 'shin' | 'tray' | 'stage' | 'frame'
const THIGH = 1.51, SHIN = 2.76, FOOT = 0.24
let kit: Promise<Record<Part, THREE.BufferGeometry>> | undefined
export const parts = () => kit ??= bytes(file).then(b => {
  const d = new DataView(b.buffer), start = 4 + d.getUint32(0, true), head = JSON.parse(new TextDecoder().decode(b.subarray(4, start))) as Record<Part, { scale: number; corners: number; at: number; order: number; orderAt: number }>
  return Object.fromEntries(Object.entries(head).map(([name, h]) => {
    const n = h.corners, p = new Float32Array(3 * n), way = new Float32Array(3 * n), paint = new Uint8Array(4 * n), kind = new Uint8Array(4 * n), order = new Uint16Array(h.order)
    for (let i = 0; i < n; i++) { const o = start + h.at + 20 * i; for (let k = 0; k < 3; k++) { p[3 * i + k] = d.getInt16(o + 2 * k, true) * h.scale; way[3 * i + k] = d.getInt8(o + 8 + k) / 127 } for (let k = 0; k < 4; k++) { paint[4 * i + k] = b[o + 12 + k]; kind[4 * i + k] = b[o + 16 + k] } }
    for (let i = 0; i < h.order; i++) order[i] = d.getUint16(start + h.orderAt + 2 * i, true)
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(way, 3)); g.setAttribute('paint', new THREE.BufferAttribute(paint, 4, true)); g.setAttribute('kind', new THREE.BufferAttribute(kind, 4, true)); g.setIndex(new THREE.BufferAttribute(order, 1)); return [name, g]
  })) as Record<Part, THREE.BufferGeometry>
}).catch(e => { kit = undefined; throw e })

/** Reads each point's colour, shine, glow and soft shadow from the model. */
export function finish() {
  const m = new THREE.MeshStandardMaterial()
  m.onBeforeCompile = s => {
    s.vertexShader = 'attribute vec4 paint,kind;varying vec4 vPaint,vKind;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaint=vec4(pow(paint.rgb,vec3(2.2)),paint.a);vKind=kind;')
    s.fragmentShader = 'varying vec4 vPaint,vKind;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb=vPaint.rgb;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vKind.y;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vKind.x;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vPaint.rgb*vPaint.a*1.5;').replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=vKind.z;reflectedLight.indirectSpecular*=mix(.15,1.,vKind.z);reflectedLight.directSpecular*=mix(.4,1.,vKind.z);')
  }
  return m
}
/** Fits a 20 Å square model to a bigger rectangle by moving its corners apart, so nothing gets squashed. */
export const stretch = (g: THREE.BufferGeometry, hx: number, hy: number) => { const q = g.clone(), p = q.getAttribute('position'); for (let i = 0; i < p.count; i++) p.setXY(i, p.getX(i) + Math.sign(p.getX(i)) * (hx - 10), p.getY(i) + Math.sign(p.getY(i)) * (hy - 10)); return q }

interface Foot { at: THREE.Vector3; from: THREE.Vector3; to: THREE.Vector3; t: number }
const UP = new THREE.Vector3(0, 0, 1), basis = (m: THREE.Matrix4, at: THREE.Vector3, x: THREE.Vector3, y: THREE.Vector3) => m.makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)).setPosition(at)
/** One bot's legs and which way it faces. Feet stay planted where they land and step when the body has moved on. */
export class Walker {
  readonly body = new THREE.Matrix4(); readonly belt = new THREE.Matrix4(); readonly legs = Array.from({ length: 8 }, () => new THREE.Matrix4())
  private feet: Foot[] | null = null; private face = 0; private spin = Math.random() * 6; private lean = new THREE.Vector2()
  move(b: Bot, w: World, t: number) {
    const [vx, vy] = b.v, speed = Math.hypot(vx, vy), quick = (r: number) => 1 - Math.exp(-r * t), grip = !!b.cargo || b.phase === 'lift' || (b.phase === 'reach' && speed < 12), air = b.p[2] - w.ground(b.p[0], b.p[1]) > STAND + 0.9
    const aim = speed > 4 ? Math.atan2(vx, -vy) : b.walk ? this.face : 0, turn = Math.atan2(Math.sin(aim - this.face), Math.cos(aim - this.face)); this.face += turn * quick(9); this.spin += t * (b.job || air ? 9 : 1.2)
    this.lean.lerp(new THREE.Vector2(vx, vy).multiplyScalar(air ? 0.007 : 0.003), quick(10))
    const P = new THREE.Vector3(...b.p), Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-this.lean.y, this.lean.x, 0)).multiply(new THREE.Quaternion().setFromAxisAngle(UP, this.face)); this.body.makeRotationFromQuaternion(Q).setPosition(P); this.belt.copy(this.body).multiply(new THREE.Matrix4().makeRotationZ(this.spin))
    const out = (k: number) => { const a = this.face + (k + 0.5) * Math.PI / 2; return new THREE.Vector3(Math.cos(a), Math.sin(a), 0) }, ground = (x: number, y: number) => new THREE.Vector3(x, y, w.seat(x, y, FOOT) - FOOT * 0.6)
    const rest = (k: number) => { const o = out(k); return ground(P.x + 3.3 * o.x + Math.max(-1.2, Math.min(1.2, vx * 0.06)), P.y + 3.3 * o.y + Math.max(-1.2, Math.min(1.2, vy * 0.06))) }
    this.feet ??= [0, 1, 2, 3].map(k => { const p = rest(k); return { at: p, from: p.clone(), to: p.clone(), t: 1 } })
    this.feet.forEach((f, k) => {
      const o = out(k)
      if (grip || air) { f.at.lerp(new THREE.Vector3(...b.p).addScaledVector(o, grip ? 1.62 : 2.5).add(new THREE.Vector3(0, 0, grip ? -GRASP : -2.5)), quick(18)); const far = f.at.clone().sub(P); if (far.length() > 6) f.at.copy(P).addScaledVector(o, 2.5).add(new THREE.Vector3(0, 0, -2.5)); f.t = 1; f.to.copy(f.at) }
      else {
        const want = rest(k), beside = this.feet![(k + 1) % 4].t < 1 || this.feet![(k + 3) % 4].t < 1, off = Math.hypot(want.x - f.to.x, want.y - f.to.y) + Math.abs(want.z - f.to.z) * 0.5
        if (f.t >= 1 && off > (speed < 1 ? 0.35 : 1.3) && (!beside || off > 3)) { f.from.copy(f.at); f.to.copy(want); f.t = 0 }
        if (f.t < 1) { f.t = Math.min(1, f.t + t / 0.13); f.at.lerpVectors(f.from, f.to, f.t); f.at.z += Math.sin(Math.PI * f.t) * 0.9 }
      }
      const hip = new THREE.Vector3(o.x * 2.02, o.y * 2.02, -0.5).applyEuler(new THREE.Euler(-this.lean.y, this.lean.x, 0)).add(P), d = f.at.clone().sub(hip), L = Math.max(SHIN - THIGH + 0.05, Math.min(THIGH + SHIN - 0.02, d.length())), u = d.normalize(), up = o.clone().multiplyScalar(0.5).add(UP); up.addScaledVector(u, -up.dot(u)).normalize()
      const c = (THIGH * THIGH + L * L - SHIN * SHIN) / (2 * THIGH * L), knee = hip.clone().addScaledVector(u, THIGH * c).addScaledVector(up, THIGH * Math.sqrt(Math.max(0, 1 - c * c))), side = new THREE.Vector3().crossVectors(u, up), end = hip.clone().addScaledVector(u, L)
      basis(this.legs[2 * k], hip, knee.clone().sub(hip).normalize(), side); basis(this.legs[2 * k + 1], knee, end.sub(knee).normalize(), side)
    })
  }
}
