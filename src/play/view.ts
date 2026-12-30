import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { V3 } from '../core/structure'
import { METALS } from '../sim/models'
import { GRASP, MOST, type World } from './world'

export type Hand = 'drag' | 'spray' | 'bots' | 'look'
export interface Way { hand: Hand; lift: boolean; clump: boolean }
/** Roughly how each metal looks in your hand. Single atoms don't really have a colour. */
export const PAINT: Record<string, string> = { Ag: '#b9c3cb', Au: '#f0b323', Cu: '#cf6f3a', Ni: '#8d8a78', Pt: '#7f8ba0' }
const TOUCHING = '#19b5ff', CREW = 40

/** A made-up nanobot: a round body, one eye, and four legs that hang down round what it carries. */
function robot() {
  const part = (g: THREE.BufferGeometry, colour: string, at: V3 = [0, 0, 0]) => { const p = g.index ? g.toNonIndexed() : g, n = p.getAttribute('position').count, c = new THREE.Color(colour); p.deleteAttribute('uv'); p.translate(...at); p.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3)); return p }
  const list = [part(new THREE.SphereGeometry(2, 24, 16).scale(1, 1, 0.72), '#3b434a'), part(new THREE.TorusGeometry(2.02, 0.3, 10, 32), '#ffc400'), part(new THREE.SphereGeometry(0.75, 16, 12), '#8fe6ff', [0, -1.55, 0.6]), part(new THREE.CylinderGeometry(0.1, 0.1, 1.4, 8).rotateX(Math.PI / 2), '#3b434a', [0, 0, 2]), part(new THREE.SphereGeometry(0.35, 12, 8), '#8fe6ff', [0, 0, 2.8])]
  const bone = (a: V3, b: V3) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), D = B.clone().sub(A), g = new THREE.CapsuleGeometry(0.2, D.length(), 4, 8); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), D.normalize())); return part(g, '#6b757d', A.add(B).multiplyScalar(0.5).toArray() as V3) }
  for (let k = 0; k < 4; k++) { const t = (k + 0.5) * Math.PI / 2, at = (r: number, z: number): V3 => [r * Math.cos(t), r * Math.sin(t), z]; list.push(bone(at(1.7, -0.5), at(2.9, -1.8)), bone(at(2.9, -1.8), at(1.7, -GRASP - 0.2))) }
  return mergeGeometries(list)!
}

export class PlayView {
  way: Way = { hand: 'bots', lift: false, clump: false }; /** Atoms under a finger right now. */ held: number[] = []; /** Tells the page something changed, a few times a second. */ tick: () => void = () => {}
  private r: THREE.WebGLRenderer; private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(34, 1, 1, 2000); private ctl: OrbitControls; private world!: World
  private atoms: THREE.InstancedMesh; private halo: THREE.InstancedMesh; private bots: THREE.InstancedMesh; private cargo: THREE.InstancedMesh; private plan: THREE.InstancedMesh; private ring: THREE.Mesh; private pad = new THREE.Group(); private pile: THREE.InstancedMesh
  private raf = 0; private stop = new AbortController(); private watch: ResizeObserver; private finger: { x: number; y: number; id: number } | null = null; private start: { from: THREE.Vector3; plane: THREE.Plane; pulls: V3[] } | null = null; private wait = 0

  constructor(private el: HTMLElement) {
    this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }); this.r.setPixelRatio(Math.min(devicePixelRatio, 2)); this.r.toneMapping = THREE.NeutralToneMapping; el.append(this.r.domElement)
    const pm = new THREE.PMREMGenerator(this.r); this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); this.scene.environmentRotation.x = Math.PI / 2; this.scene.environmentIntensity = 0.75
    const sun = new THREE.DirectionalLight(0xffffff, 1.7); sun.position.set(-30, -20, 60); this.scene.add(sun); this.cam.up.set(0, 0, 1)
    const metal = new THREE.MeshPhysicalMaterial({ roughness: 0.3, metalness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.25 }), many = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => { const q = new THREE.InstancedMesh(g, m, n); q.count = 0; q.frustumCulled = false; this.scene.add(q); return q }
    this.atoms = many(new THREE.IcosahedronGeometry(1, 4), metal, MOST + 40); this.cargo = many(new THREE.IcosahedronGeometry(1, 4), metal, CREW); this.pile = many(new THREE.IcosahedronGeometry(1, 4), metal, 5)
    this.halo = many(new THREE.IcosahedronGeometry(1, 4), new THREE.MeshBasicMaterial({ color: TOUCHING, side: THREE.BackSide }), 200)
    this.bots = many(robot(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.2 }), CREW)
    this.plan = many(new THREE.RingGeometry(0.5, 0.85, 20), new THREE.MeshBasicMaterial({ color: TOUCHING, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthTest: false }), 640); this.plan.renderOrder = 3
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 48), new THREE.MeshBasicMaterial({ color: TOUCHING, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthTest: false })); this.ring.renderOrder = 3; this.ring.visible = false; this.scene.add(this.ring)
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(9, 8, 1.2, 6).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x4a5258, roughness: 0.5, metalness: 0.4 })); this.pad.add(tray); this.scene.add(this.pad)
    this.ctl = new OrbitControls(this.cam, this.r.domElement); this.ctl.enableDamping = !matchMedia('(prefers-reduced-motion: reduce)').matches; this.ctl.dampingFactor = 0.12; this.ctl.maxPolarAngle = Math.PI * 0.49; this.ctl.minDistance = 18; this.ctl.maxDistance = 400; this.ctl.touches.TWO = THREE.TOUCH.DOLLY_ROTATE
    this.watch = new ResizeObserver(() => { const { clientWidth: w, clientHeight: h } = el; if (!w || !h) return; const first = this.cam.aspect === 1; this.r.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); if (first) this.home() }); this.watch.observe(el); this.pointers()
    let last = performance.now(), n = 0, told = 0
    const loop = () => {
      this.raf = requestAnimationFrame(loop); const now = performance.now(), t = Math.min(0.1, (now - last) / 1000); last = now; if (!this.world) return
      const w = this.world; this.act(t); w.fly(t); if (n++ % 3 === 0) w.settleIn()
      // Slow devices run fewer moments a frame, so touch stays quick and only the atoms slow down.
      const until = performance.now() + Math.max(8, t * 450); for (let k = Math.ceil(t * 240); k > 0 && performance.now() < until; k--) w.step()
      this.ctl.update(); this.draw(); if (now - told > 200) { told = now; this.tick() }
    }
    loop()
  }
  use(w: World) { this.drop(); this.world = w; this.pad.position.set(w.dock[0], w.dock[1], w.dock[2] - GRASP - 2.2); this.home() }
  home() {
    if (!this.world) return
    const { half: [hx, hy], dock } = this.world, pts = [[-hx, -hy, 0], [hx, -hy, 0], [-hx, hy, 0], [hx, hy, 0], [-9, dock[1] + 5, dock[2] + 6], [9, dock[1] + 5, dock[2] + 6]].map(p => new THREE.Vector3(...p as V3)), at = new THREE.Vector3(0, 5, 0), dir = new THREE.Vector3(0.18, -0.62, 0.8).normalize(), v = new THREE.Vector3()
    let d = 40; for (; d < 380; d += 3) { this.cam.position.copy(at).addScaledVector(dir, d); this.cam.lookAt(at); this.cam.updateMatrixWorld(); if (pts.every(p => { v.copy(p).project(this.cam); return Math.abs(v.x) < 0.93 && Math.abs(v.y) < 0.9 })) break }
    this.ctl.target.copy(at); this.ctl.update()
  }

  // ---- Fingers ---------------------------------------------------------------
  private ray(x: number, y: number) { const b = this.r.domElement.getBoundingClientRect(), c = new THREE.Raycaster(); c.setFromCamera(new THREE.Vector2((x - b.left) / b.width * 2 - 1, 1 - (y - b.top) / b.height * 2), this.cam); return c.ray }
  private hit(x: number, y: number, slack = 0) {
    const { origin: o, direction: d } = this.ray(x, y), q = this.world.sim.x; let best = Infinity, at = -1
    for (let i = 0; i < this.world.id.length; i++) { const X = q[3 * i] - o.x, Y = q[3 * i + 1] - o.y, Z = q[3 * i + 2] - o.z, t = X * d.x + Y * d.y + Z * d.z, r = size(this.world.el[i]) + slack, m = X * X + Y * Y + Z * Z - t * t; if (t < 0 || m > r * r) continue; const f = t - Math.sqrt(r * r - m); if (f < best) { best = f; at = i } }
    return at
  }
  /** Where a finger points on the surface, or null off the edge of it. */
  private ground(x: number, y: number): [number, number] | null {
    const i = this.hit(x, y), p = this.ray(x, y).intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), i < 0 ? 0 : -this.world.spot(i)[2]), new THREE.Vector3()); return p && this.world.inside(p.x, p.y) ? [p.x, p.y] : null
  }
  private begin(x: number, y: number, touch: boolean): boolean {
    const w = this.world, { hand, lift, clump } = this.way; if (hand === 'look') return false
    if (hand !== 'drag') { const g = this.ground(x, y); if (!g) return false; if (hand === 'bots') { w.point(...g, true) } return true }
    const i = this.hit(x, y, touch ? 0.3 : 0); if (i < 0 || w.sim.held[i]) return false
    const c = w.spot(i), ids = clump ? w.id.flatMap((_, k) => { const p = w.spot(k); return !w.sim.held[k] && Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) < 1.45 * w.d ? [k] : [] }) : [i]
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(lift ? this.cam.getWorldDirection(new THREE.Vector3()) : new THREE.Vector3(0, 0, 1), new THREE.Vector3(...c)), from = this.ray(x, y).intersectPlane(plane, new THREE.Vector3()); if (!from) return false
    this.held = ids.map(k => w.id[k]); const pulls = ids.map(k => w.spot(k)); w.pulls.push(...ids.map((k, q) => ({ id: w.id[k], to: [...pulls[q]] as V3, flat: !lift }))); this.start = { from, plane, pulls }; return true
  }
  /** Keeps doing what the finger is doing, even while it stays still. */
  private act(t: number) {
    const f = this.finger, w = this.world; if (!f) return
    if (this.way.hand === 'drag') {
      const to = this.start && this.ray(f.x, f.y).intersectPlane(this.start.plane, new THREE.Vector3()); if (!to) return
      const d = to.sub(this.start!.from); d.clampLength(0, 60); for (const p of w.pulls) { const k = this.held.indexOf(p.id); if (k >= 0) p.to = [0, 1, 2].map(q => this.start!.pulls[k][q] + d.getComponent(q)) as V3 }
    } else { const g = this.ground(f.x, f.y); if (!g) return; if (this.way.hand === 'bots') w.point(...g); else { w.target = g; for (this.wait += t; this.wait > 0.07; this.wait -= 0.07) w.spray(...g) } }
  }
  private drop() { if (this.held.length) this.world?.release(this.held); this.held = []; this.start = null; this.finger = null }
  private pointers() {
    const c = this.r.domElement, opt = { signal: this.stop.signal, capture: true }, touching = new Set<number>()
    c.addEventListener('pointerdown', e => {
      touching.add(e.pointerId); if (touching.size > 1) return this.drop() // Two fingers always turn and zoom.
      const busy = e.button === 0 && this.world && this.begin(e.clientX, e.clientY, e.pointerType === 'touch')
      this.ctl.touches.ONE = busy ? null : THREE.TOUCH.ROTATE; this.ctl.mouseButtons.LEFT = busy ? null : THREE.MOUSE.ROTATE; if (busy) this.finger = { x: e.clientX, y: e.clientY, id: e.pointerId }
    }, opt)
    addEventListener('pointermove', e => {
      const f = this.finger; if (f?.id !== e.pointerId) return
      // A quick swipe skips over places, so fill in the ones between.
      if (this.way.hand === 'bots' && this.world.order !== 'follow') { const n = Math.ceil(Math.hypot(e.clientX - f.x, e.clientY - f.y) / 6); for (let k = 1; k < n; k++) { const g = this.ground(f.x + (e.clientX - f.x) * k / n, f.y + (e.clientY - f.y) * k / n); if (g) this.world.point(...g) } }
      f.x = e.clientX; f.y = e.clientY
    }, opt)
    const up = (e: PointerEvent) => { touching.delete(e.pointerId); if (this.finger?.id === e.pointerId) this.drop() }; addEventListener('pointerup', up, opt); addEventListener('pointercancel', up, opt)
  }
  /** Hardest any finger is pulling, in nanonewtons. */
  effort() { let q = 0; for (const p of this.world.pulls) if (this.held.includes(p.id)) q = Math.max(q, p.now ?? 0); return q * 1.602 }

  private draw() {
    const w = this.world, x = w.sim.x, M = new THREE.Matrix4(), C = new THREE.Color(), put = (m: THREE.InstancedMesh, i: number, r: number, p: ArrayLike<number>, o = 0) => m.setMatrixAt(i, M.makeScale(r, r, r).setPosition(p[o], p[o + 1], p[o + 2])), done = (m: THREE.InstancedMesh, n: number) => { m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true }
    // Higher atoms are drawn brighter, so bumps show.
    for (let i = 0; i < w.id.length; i++) { put(this.atoms, i, size(w.el[i]), x, 3 * i); this.atoms.setColorAt(i, C.set(PAINT[w.el[i]]).multiplyScalar(Math.max(0.45, Math.min(1.1, 0.72 + 0.075 * x[3 * i + 2])))) } done(this.atoms, w.id.length)
    let h = 0; for (const p of w.pulls) { const i = w.index(p.id); if (i >= 0 && h < 200) put(this.halo, h++, size(w.el[i]) + 0.22, x, 3 * i) } done(this.halo, h)
    let c = 0; const E = new THREE.Euler(), Q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3()
    w.bots.forEach((b, i) => { this.bots.setMatrixAt(i, M.compose(P.set(...b.p), Q.setFromEuler(E.set(-b.v[1] * 0.009, b.v[0] * 0.009, 0)), one)); if (b.cargo) { put(this.cargo, c, size(b.cargo), [b.p[0], b.p[1], b.p[2] - GRASP]); this.cargo.setColorAt(c++, C.set(PAINT[b.cargo])) } }); done(this.bots, w.bots.length); done(this.cargo, c)
    let j = 0; for (const q of [...w.jobs, ...w.bots.flatMap(b => b.job ? [b.job] : [])]) { const [a, b] = w.sites[q.site]; if (j < 640) put(this.plan, j++, 1, [a, b, w.height(a, b) + 1.7]) } done(this.plan, j)
    const crew = w.bots.length > 0; this.pad.visible = crew; for (let k = 0; k < 5; k++) { const r = size(w.paint), t = k * Math.PI / 2; put(this.pile, k, r, k < 4 ? [w.dock[0] + 1.42 * r * Math.cos(t), w.dock[1] + 1.42 * r * Math.sin(t), this.pad.position.z + 0.6 + r] : [w.dock[0], w.dock[1], this.pad.position.z + 0.6 + 2.35 * r]); this.pile.setColorAt(k, C.set(PAINT[w.paint])) } done(this.pile, crew ? 5 : 0)
    const wide = this.way.hand === 'spray' ? 4.5 : w.order === 'cover' ? 6 : w.order === 'follow' ? 2.5 : 2; this.ring.visible = this.way.hand === 'bots' ? (w.order === 'follow' || !!this.finger) : this.way.hand === 'spray' && !!this.finger; this.ring.scale.setScalar(wide); this.ring.position.set(w.target[0], w.target[1], w.height(...w.target) + 1.8)
    this.r.render(this.scene, this.cam)
  }
  /** Where a place in the world sits on screen, for tests. */
  where(p: V3) { const t = new THREE.Vector3(...p).project(this.cam), b = this.r.domElement.getBoundingClientRect(); return { x: b.left + (t.x + 1) / 2 * b.width, y: b.top + (1 - t.y) / 2 * b.height } }
  get now() { return this.world }
  dispose() { cancelAnimationFrame(this.raf); this.stop.abort(); this.watch.disconnect(); this.ctl.dispose(); this.scene.traverse(o => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose() } }); this.r.dispose(); this.el.replaceChildren() }
}
/** Half the gap between neighbours in the pure metal, so touching atoms look like they touch. */
const size = (el: string) => METALS[el][1] / Math.SQRT2 / 2
