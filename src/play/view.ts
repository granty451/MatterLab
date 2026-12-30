import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { V3 } from '../core/structure'
import { finish, parts, stretch, Walker, type Part } from './bot'
import { GRASP, MOST, size, TRIES, type World } from './world'

export type Hand = 'drag' | 'spray' | 'bots' | 'look'
export interface Way { hand: Hand; lift: boolean; clump: boolean }
/** Roughly how each metal looks in your hand. Single atoms don't really have a colour. */
export const PAINT: Record<string, string> = { Ag: '#b9c3cb', Au: '#f0b323', Cu: '#cf6f3a', Ni: '#8d8a78', Pt: '#7f8ba0' }
const TOUCHING = '#19b5ff', CREW = 40

export class PlayView {
  way: Way = { hand: 'bots', lift: false, clump: false }; /** Atoms under a finger right now. */ held: number[] = []; /** Tells the page something changed, a few times a second. */ tick: () => void = () => {}; /** Tells the page the bots couldn't be loaded. */ trouble: () => void = () => {}
  private r: THREE.WebGLRenderer; private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(34, 1, 1, 2000); private ctl: OrbitControls; private world!: World
  private atoms: THREE.InstancedMesh; private halo: THREE.InstancedMesh; private crew: Partial<Record<Part, THREE.InstancedMesh>> = {}; private walkers: Walker[] = []; private kit: Record<Part, THREE.BufferGeometry> | null = null; private sun = new THREE.DirectionalLight(0xffffff, 2.1); private ghosts: THREE.InstancedMesh; private cargo: THREE.InstancedMesh; private plan: THREE.InstancedMesh; private ring: THREE.Mesh; private pad = new THREE.Group(); private base = new THREE.Group(); private pile: THREE.InstancedMesh
  private raf = 0; private stop = new AbortController(); private watch: ResizeObserver; private finger: { x: number; y: number; id: number } | null = null; private start: { from: THREE.Vector3; plane: THREE.Plane; atoms: Map<number, V3> } | null = null; private wait = 0; private high = false; private fresh = false; private laid = 0; private slow = 0; private plain = 0

  constructor(private el: HTMLElement) {
    this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }); this.r.setPixelRatio(Math.min(devicePixelRatio, 2)); this.r.toneMapping = THREE.NeutralToneMapping; el.append(this.r.domElement)
    const pm = new THREE.PMREMGenerator(this.r); this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); this.scene.environmentRotation.x = Math.PI / 2; this.scene.environmentIntensity = 0.75
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap; const { shadow } = this.sun; this.sun.castShadow = true; shadow.mapSize.set(2048, 2048); shadow.normalBias = 0.25; shadow.radius = 3; this.scene.add(this.sun, this.sun.target); this.cam.up.set(0, 0, 1)
    const metal = new THREE.MeshPhysicalMaterial({ roughness: 0.3, metalness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.25 }), many = (g: THREE.BufferGeometry, m: THREE.Material, n: number, solid = true) => { const q = new THREE.InstancedMesh(g, m, n); q.count = 0; q.castShadow = q.receiveShadow = solid; q.frustumCulled = false; this.scene.add(q); return q }
    const ball = new THREE.IcosahedronGeometry(1, 3); this.atoms = many(ball, metal, MOST + 40); this.cargo = many(ball, metal, CREW); this.pile = many(ball, metal, 5)
    this.halo = many(ball, new THREE.MeshBasicMaterial({ color: TOUCHING, side: THREE.BackSide }), 200, false)
    this.ghosts = many(ball, new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.42, roughness: 0.6, depthWrite: false }), 640, false)
    parts().then(kit => {
      if (this.stop.signal.aborted) return; const paint = finish(); this.kit = kit; this.pad.add(solid(kit.tray, paint)); for (const [k, n] of [['body', 1], ['belt', 1], ['thigh', 4], ['shin', 4]] as const) this.crew[k] = many(kit[k], paint, n * CREW); this.stand()
    }).catch(() => this.trouble())
    this.plan = many(new THREE.RingGeometry(0.5, 0.85, 20), new THREE.MeshBasicMaterial({ color: TOUCHING, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthTest: false }), 640, false); this.plan.renderOrder = 3
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 48), new THREE.MeshBasicMaterial({ color: TOUCHING, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthTest: false })); this.ring.renderOrder = 3; this.ring.visible = false; this.scene.add(this.ring)
    this.scene.add(this.pad, this.base)
    this.ctl = new OrbitControls(this.cam, this.r.domElement); this.ctl.enableDamping = !matchMedia('(prefers-reduced-motion: reduce)').matches; this.ctl.rotateSpeed = 1.6; this.ctl.zoomSpeed = 1.8; this.ctl.maxPolarAngle = Math.PI * 0.49; this.ctl.minDistance = 18; this.ctl.maxDistance = 400; this.ctl.touches.TWO = THREE.TOUCH.DOLLY_ROTATE
    this.watch = new ResizeObserver(() => { if (this.cam.aspect === 1) this.home(); else this.fit() }); this.watch.observe(el); this.pointers()
    let last = performance.now(), n = 0, told = 0
    const loop = () => {
      this.raf = requestAnimationFrame(loop); const now = performance.now(), real = Math.min(0.5, (now - last) / 1000), t = Math.min(0.1, real); last = now; if (!this.world) return
      const w = this.world; this.act(t); w.fly(t); if (n++ % 3 === 0) w.settleIn()
      // Slow devices run fewer moments a frame, so touch stays quick and only the atoms slow down.
      const until = performance.now() + Math.max(8, t * 450); for (let k = Math.ceil(t * 240); k > 0 && performance.now() < until; k--) w.step()
      if (this.laid !== this.rows()) this.stand()
      // A device that can't keep up gets a plainer picture: first no shadows and fewer pixels, then fewer still and simpler atoms.
      this.slow = Math.max(0, this.slow + (real > 0.045 ? real : -real)); if (this.slow > 1.5 && this.plain < 2) { this.slow = 0; this.r.setPixelRatio(Math.min(this.r.getPixelRatio(), this.plain++ ? 0.7 : 1)); this.sun.castShadow = false; if (this.plain === 2) { const ball = new THREE.IcosahedronGeometry(1, 2); for (const m of [this.atoms, this.cargo, this.pile, this.halo, this.ghosts]) { m.geometry.dispose(); m.geometry = ball } } }
      // Set by the clock, so turning keeps up with your hand on a slow screen too.
      this.ctl.dampingFactor = 1 - Math.exp(-18 * t); this.ctl.update(); this.draw(t); if (now - told > 200) { told = now; this.tick() }
    }
    loop()
  }
  use(w: World) { this.drop(); this.world = w; this.walkers = []; this.fresh = true; this.pad.position.set(...w.dock); this.stand(); this.home() }
  /** How many rows of bots are parked. */
  private rows() { const n = this.world.bots.length; return n > 23 ? 5.8 : Math.min(5, Math.ceil(n / 4)) }
  /** Fits the stage and the frame round the metal, and points the light so everything has a shadow. */
  private stand() {
    if (!this.world) return; this.laid = this.rows(); const { half: [hx, hy], floor, d } = this.world, front = -hy - 9, back = hy + 10 + Math.max(16, this.rows() * 5.6), wide = Math.max(hx + 9, 25), mid = (front + back) / 2
    if (this.kit) { for (const o of this.base.children) (o as THREE.Mesh).geometry.dispose(); this.base.clear(); const m = this.pad.children[0] as THREE.Mesh, stage = solid(stretch(this.kit.stage, wide, (back - front) / 2), m.material as THREE.Material), frame = solid(stretch(this.kit.frame, hx + d / 2, hy + d / 2), m.material as THREE.Material); stage.position.set(0, mid, floor); frame.position.z = floor; this.base.add(stage, frame) }
    this.sun.position.set(-45, mid - 25, 80); this.sun.target.position.set(0, mid, 0); const c = this.sun.shadow.camera, r = Math.hypot(wide, (back - front) / 2) + 4; c.left = c.bottom = -r; c.right = c.top = r; c.near = 1; c.far = 220; c.updateProjectionMatrix()
  }
  private fit() { const { clientWidth: w, clientHeight: h } = this.el; if (!w || !h) return; this.r.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix() }
  /** Fits it all in view. Looks almost straight down for drawing, so lines come out where your finger is. */
  home(high = this.high) {
    this.high = high; this.fit(); if (!this.world) return // The controls may have just changed how much room there is.
    const { half: [hx, hy], dock, floor } = this.world, back = dock[1] + Math.max(9, this.rows() * 5.6 - 7), pts = [[-hx - 3, -hy - 4, floor], [hx + 3, -hy - 4, floor], [-hx - 3, hy, 4], [hx + 3, hy, 4], [-17, back, floor + 6], [17, back, floor + 6]].map(p => new THREE.Vector3(...p as V3)), dir = (high ? new THREE.Vector3(0, -0.2, 1) : new THREE.Vector3(0.14, -0.72, 0.78)).normalize(), v = new THREE.Vector3(), at = new THREE.Vector3(0, 6, 0)
    // Centres it on screen first, then backs off until it fits.
    for (let go = 0; go < 4; go++) {
      let d = 40, box = [0, 0, 0, 0]; for (; d < 380; d += 2) { this.cam.position.copy(at).addScaledVector(dir, d); this.cam.lookAt(at); this.cam.updateMatrixWorld(); box = [9, -9, 9, -9]; for (const p of pts) { v.copy(p).project(this.cam); box = [Math.min(box[0], v.x), Math.max(box[1], v.x), Math.min(box[2], v.y), Math.max(box[3], v.y)] } if (box[1] - box[0] < 1.92 && box[3] - box[2] < 1.86) break }
      const h = d * Math.tan(this.cam.fov * Math.PI / 360); at.y += (box[2] + box[3]) / 2 * h / Math.max(0.5, dir.z)
    }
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
    const i = this.hit(x, y, touch ? 0.4 : 0.15); if (i < 0 || w.sim.held[i]) return false
    const c = w.spot(i), ids = clump ? w.id.flatMap((_, k) => { const p = w.spot(k); return !w.sim.held[k] && Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) < 1.45 * w.d ? [k] : [] }) : [i]
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(lift ? this.cam.getWorldDirection(new THREE.Vector3()) : new THREE.Vector3(0, 0, 1), new THREE.Vector3(...c)), from = this.ray(x, y).intersectPlane(plane, new THREE.Vector3()); if (!from) return false
    this.held = ids.map(k => w.id[k]); this.start = { from, plane, atoms: w.grab(this.held) }; return true
  }
  /** Keeps doing what the finger is doing, even while it stays still. */
  private act(t: number) {
    const f = this.finger, w = this.world; if (!f) return
    if (this.way.hand === 'drag') {
      const to = this.start && this.ray(f.x, f.y).intersectPlane(this.start.plane, new THREE.Vector3()); if (!to) return
      const d = to.sub(this.start!.from); d.clampLength(0, 90); w.haul(this.start!.atoms, d.toArray(), this.way.lift)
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

  private draw(t: number) {
    const w = this.world, x = w.sim.x, M = new THREE.Matrix4(), C = new THREE.Color(), put = (m: THREE.InstancedMesh, i: number, r: number, p: ArrayLike<number>, o = 0) => m.setMatrixAt(i, M.makeScale(r, r, r).setPosition(p[o], p[o + 1], p[o + 2])), done = (m: THREE.InstancedMesh, n: number) => { m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true }
    // Higher atoms are drawn brighter, so bumps show.
    for (let i = 0; i < w.id.length; i++) { put(this.atoms, i, size(w.el[i]), x, 3 * i); this.atoms.setColorAt(i, C.set(PAINT[w.el[i]]).multiplyScalar(Math.max(0.45, Math.min(1.1, 0.72 + 0.075 * x[3 * i + 2])))) } done(this.atoms, w.id.length)
    let h = 0; for (const p of w.pulls) { const i = w.index(p.id); if (i >= 0 && h < 200) put(this.halo, h++, size(w.el[i]) + 0.22, x, 3 * i) } done(this.halo, h)
    let c = 0; const { body, belt, thigh, shin } = this.crew
    w.bots.forEach((b, i) => {
      const k = this.walkers[i] ??= new Walker(); k.move(b, w, this.fresh ? 0.1 : t); if (b.cargo) { put(this.cargo, c, size(b.cargo), [b.p[0], b.p[1], b.p[2] - GRASP]); this.cargo.setColorAt(c++, C.set(PAINT[b.cargo])) }
      body?.setMatrixAt(i, k.body); belt?.setMatrixAt(i, k.belt); k.legs.forEach((m, j) => (j & 1 ? shin : thigh)?.setMatrixAt(4 * i + (j >> 1), m))
    }); this.fresh = false; this.walkers.length = w.bots.length; done(this.cargo, c); for (const m of [body, belt]) if (m) done(m, w.bots.length); for (const m of [thigh, shin]) if (m) done(m, 4 * w.bots.length)
    // What's still to come: see-through atoms where they'll go, and rings round the ones to take away.
    let j = 0, g = 0; for (const q of w.order === 'program' ? [] : [...w.jobs, ...w.bots.flatMap(b => b.job ? [b.job] : [])]) { const [x0, y0] = w.sites[q.site]; if (q.take) { if (j < 640) put(this.plan, j++, 1, [x0, y0, w.height(x0, y0) + 1.7]) } else if (g < 640) { const r = size(q.el); put(this.ghosts, g, r, [x0, y0, w.seat(x0, y0, r)]); this.ghosts.setColorAt(g++, C.set(PAINT[q.el])) } }
    if (w.order === 'program') {
      for (const s of w.slots.values()) if (s.state === 'open' && s.tries < TRIES && g < 640) { const el = s.el ?? w.surface; put(this.ghosts, g, size(el), s.p); this.ghosts.setColorAt(g++, C.set(PAINT[el])) }
      for (const b of w.bots) if (b.job?.take && b.phase === 'reach') { const i = w.index(b.job.atom!); if (i >= 0) { const p = w.spot(i); put(this.plan, j++, 1, [p[0], p[1], p[2] + 1.7]) } }
    }
    done(this.plan, j); done(this.ghosts, g)
    const some = w.bots.length > 0, stock = (w.order === 'program' && w.rules.find(r => r.from === 'tray')?.el) || w.paint; for (let k = 0; k < 5; k++) { const r = size(stock), a = k * Math.PI / 2; put(this.pile, k, r, k < 4 ? [w.dock[0] + 1.42 * r * Math.cos(a), w.dock[1] + 1.42 * r * Math.sin(a), w.dock[2] + r] : [w.dock[0], w.dock[1], w.dock[2] + 2.41 * r]); this.pile.setColorAt(k, C.set(PAINT[stock])) } done(this.pile, some ? 5 : 0)
    const wide = this.way.hand === 'spray' ? 4.5 : w.order === 'cover' ? 6 : w.order === 'follow' ? 2.5 : 2; this.ring.visible = this.way.hand === 'bots' ? (w.order === 'follow' || (w.order === 'program' && !!w.rules.length && w.rules[w.chosen].make !== 'tray') || (!!this.finger && w.order !== 'draw' && w.order !== 'program')) : this.way.hand === 'spray' && !!this.finger; this.ring.scale.setScalar(wide); this.ring.position.set(w.target[0], w.target[1], w.height(...w.target) + 1.8)
    this.r.render(this.scene, this.cam)
  }
  /** Where a place in the world sits on screen, for tests. */
  where(p: V3) { const t = new THREE.Vector3(...p).project(this.cam), b = this.r.domElement.getBoundingClientRect(); return { x: b.left + (t.x + 1) / 2 * b.width, y: b.top + (1 - t.y) / 2 * b.height } }
  get now() { return this.world }
  dispose() { cancelAnimationFrame(this.raf); this.stop.abort(); this.watch.disconnect(); this.ctl.dispose(); this.sun.dispose(); this.scene.traverse(o => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose() } }); this.r.dispose(); this.el.replaceChildren() }
}
const solid = (g: THREE.BufferGeometry, m: THREE.Material) => { const q = new THREE.Mesh(g, m); q.castShadow = q.receiveShadow = true; return q }
