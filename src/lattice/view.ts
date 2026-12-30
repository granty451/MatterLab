import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { MOST, type Frozen, type Press } from './squash'

const HEAT = ['#5b6b73', '#7a2f8f', '#d8374a', '#ff8a1f', '#ffc21a'].map(c => new THREE.Color(c))
const heat = (t: number, out: THREE.Color) => { const k = Math.max(0, Math.min(1, t)) * (HEAT.length - 1), i = Math.min(HEAT.length - 2, Math.floor(k)); return out.copy(HEAT[i]).lerp(HEAT[i + 1], k - i) }

/** Draws the lattice, and turns a finger on it into a squash. Lattice up is screen up. */
export class PressView {
  private r: THREE.WebGLRenderer; private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(30, 1, 1, 2000); private ctl: OrbitControls; private stop = new AbortController(); private watch: ResizeObserver; private raf = 0; private dirty = true
  private rods?: THREE.InstancedMesh; private balls?: THREE.InstancedMesh; private plates: THREE.Mesh[] = []; private p: Press | null = null; private frames: Frozen[] = []; private grow = 1; private by = 0
  private mat = new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.3 }); private steel = new THREE.MeshPhysicalMaterial({ color: 0xaeb4ba, metalness: 0.85, roughness: 0.35 })

  constructor(private el: HTMLElement, push: (by: number | null) => void) {
    this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }); this.r.setPixelRatio(Math.min(devicePixelRatio, 2)); this.r.toneMapping = THREE.NeutralToneMapping; el.append(this.r.domElement)
    const pm = new THREE.PMREMGenerator(this.r); this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture; pm.dispose()
    const key = new THREE.DirectionalLight(0xffffff, 2); key.position.set(-1, 3, 2); this.scene.add(key)
    this.ctl = new OrbitControls(this.cam, this.r.domElement); this.ctl.enablePan = false; this.ctl.enableDamping = true; this.ctl.rotateSpeed = 1.6; this.ctl.zoomSpeed = 1.8; this.ctl.maxPolarAngle = Math.PI * 0.6; this.ctl.addEventListener('change', () => { this.dirty = true })
    // A finger that lands on the block pushes it. Anywhere else turns the view.
    const c = this.r.domElement, opt = { signal: this.stop.signal, capture: true }; let held: { id: number; y: number; by: number } | null = null
    c.addEventListener('pointerdown', e => { if (held || !e.isPrimary || !this.p || !this.hit(e.clientX, e.clientY)) return; e.stopImmediatePropagation(); held = { id: e.pointerId, y: e.clientY, by: this.by }; c.setPointerCapture(e.pointerId); push(this.by) }, opt)
    c.addEventListener('pointermove', e => { 
      if (!held) { if (e.pointerType === 'mouse' && !e.buttons) c.style.cursor = this.p && this.hit(e.clientX, e.clientY) ? 'ns-resize' : 'grab'; return } if (e.pointerId !== held.id) return; e.stopImmediatePropagation()
      // A finger moves the plate exactly as far as it goes. A mouse or trackpad gets extra, so half the height is a flick, not a long haul. Turning round at either end answers straight away.
      const seen = 2 * this.cam.position.distanceTo(this.ctl.target) * Math.tan(this.cam.fov * Math.PI / 360) / c.clientHeight, gain = e.pointerType === 'touch' || this.grow > 1 ? 1 : 2.5, end = this.p!.s.limit ? this.frames.at(-1)!.by : MOST
      held.by = Math.max(0, Math.min(end, held.by + (e.clientY - held.y) * seen / this.p!.tall / this.grow * gain)); held.y = e.clientY; push(held.by)
    }, opt)
    for (const t of ['pointerup', 'pointercancel'] as const) c.addEventListener(t, e => { if (!held || e.pointerId !== held.id) return; e.stopImmediatePropagation(); held = null; push(null) }, opt)
    this.watch = new ResizeObserver(() => { const { clientWidth: w, clientHeight: h } = el; if (!w || !h) return; const first = this.cam.aspect === 1; this.r.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.dirty = true; if (first) this.home() }); this.watch.observe(el)
    let was = performance.now(); const loop = () => { this.raf = requestAnimationFrame(loop); const now = performance.now(); this.ctl.dampingFactor = 1 - Math.exp(-0.018 * (now - was)); was = now; this.ctl.update(); if (this.dirty) { this.dirty = false; this.r.render(this.scene, this.cam) } }; loop()
  }
  private hit(x: number, y: number) { const b = this.r.domElement.getBoundingClientRect(), c = new THREE.Raycaster(); c.setFromCamera(new THREE.Vector2((x - b.left) / b.width * 2 - 1, 1 - (y - b.top) / b.height * 2), this.cam); const s = this.p!.tall / 2 + this.p!.r; return c.ray.intersectsBox(new THREE.Box3(new THREE.Vector3(-s, -s - 3, -s), new THREE.Vector3(s, s + 3, s))) }
  home() { const s = (this.p?.tall ?? 36) * 2.2, half = Math.tan(this.cam.fov * Math.PI / 360), d = Math.max(s / 2 / half, s * 0.46 / half / this.cam.aspect); this.ctl.minDistance = d * 0.35; this.ctl.maxDistance = d * 2.5; this.ctl.target.set(0, 0, 0); this.cam.position.set(d * 0.42, d * 0.3, d * 0.86); this.dirty = true }
  /** A new lattice. `frames` keeps filling up as the sums finish. */
  load(p: Press, frames: Frozen[]) {
    const fresh = this.p?.tall !== p.tall; for (const m of [this.rods, this.balls, ...this.plates]) if (m) { this.scene.remove(m); m.geometry.dispose() } this.rods?.dispose(); this.balls?.dispose()
    this.p = p; this.frames = frames; this.by = 0; const w = p.tall + 2 * p.r + 4
    this.rods = new THREE.InstancedMesh(new THREE.CylinderGeometry(p.r, p.r, 1, 14, 1, true), this.mat, p.halves.length); this.balls = new THREE.InstancedMesh(new THREE.SphereGeometry(p.r, 14, 10), this.mat, p.frame.n)
    this.plates = [0, 1].map(() => new THREE.Mesh(new THREE.BoxGeometry(w, 3, w), this.steel)); for (const m of [this.rods, this.balls]) m.frustumCulled = false; this.scene.add(this.rods, this.balls, ...this.plates); if (fresh) this.home()
  }
  /** Shows it squashed by a share of its height, drawn `grow` times bigger than real. */
  show(by: number, grow: number) {
    const p = this.p, F = this.frames; if (!p || !F.length || !this.rods || !this.balls) return
    this.by = by; this.grow = grow; let i = F.findIndex(f => f.by >= by - 1e-9); if (i < 0) i = F.length - 1
    const b = F[i], a = F[Math.max(0, i - 1)], t = b.by > a.by ? Math.min(1, (by - a.by) / (b.by - a.by)) : 1, half = p.tall / 2, rest = F[0].x, snap = !!b.snaps && t > 0.999, n = p.frame.n
    const at = (k: number, v: THREE.Vector3) => { const q = (c: number) => { const j = 3 * k + c, r = rest[j]; return r + (a.x[j] + (b.x[j] - a.x[j]) * t - r) * grow - half }; return v.set(q(0), q(2), -q(1)) }
    const m = new THREE.Matrix4(), A = new THREE.Vector3(), B = new THREE.Vector3(), d = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), s = new THREE.Vector3(), col = new THREE.Color(), worst = new Float32Array(n)
    p.halves.forEach((h, k) => {
      const v = a.stress[k] + (b.stress[k] - a.stress[k]) * t, gone = snap && Math.max(b.stress[k], b.stress[k ^ 1]) > 0.97; at(h.a, A); at(h.b, B); worst[h.a] = Math.max(worst[h.a], v); worst[h.b] = Math.max(worst[h.b], v)
      if (gone) (k % 2 ? A : B).lerp(k % 2 ? B : A, 0.45) // The even half starts at a joint and ends mid-strut, so this opens a gap in the middle.
      d.subVectors(B, A); const L = d.length(); q.setFromUnitVectors(up, d.divideScalar(L)); this.rods!.setMatrixAt(k, m.compose(A.add(B).multiplyScalar(0.5), q, s.set(1, L, 1))); this.rods!.setColorAt(k, gone ? col.set('#ff2a1a') : heat(v, col))
      if (gone) worst[h.b * (1 - k % 2) + h.a * (k % 2)] = -1
    })
    for (let k = 0; k < n; k++) { const gone = worst[k] < 0; this.balls.setMatrixAt(k, m.compose(at(k, A), q.identity(), s.setScalar(gone ? 0 : 1))); this.balls.setColorAt(k, heat(worst[k], col)) }
    for (const x of [this.rods, this.balls]) { x.instanceMatrix.needsUpdate = true; if (x.instanceColor) x.instanceColor.needsUpdate = true }
    this.plates[0].position.y = -half - p.r / 2 - 1.5; this.plates[1].position.y = half - p.tall * by * grow + p.r / 2 + 1.5; this.dirty = true
  }
  /** Where the middle of the block sits on screen, for tests. */
  where() { const b = this.r.domElement.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 } }
  dispose() { cancelAnimationFrame(this.raf); this.stop.abort(); this.watch.disconnect(); this.ctl.dispose(); this.r.dispose(); this.el.replaceChildren() }
}
