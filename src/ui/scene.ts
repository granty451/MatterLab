import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { add, centre, directions, ELEMENT, mul, openDirection, sub, toCart, type Bond, type Structure, type V3 } from '../core/structure'
import type { Look, Tool } from './store'

export interface Props { s: Structure; bonds: Bond[]; selection: Set<number>; marks: number[]; tool: Tool; el: string; look: Look; dark: boolean; glow?: Float32Array | null }
export interface Events {
  tap(id: number | null, more: boolean): void
  place(p: V3, on: number | null): void
  moving(s: Structure): void
  moved(s: Structure, ids: number[]): void
  box(ids: number[], more: boolean): void
}
const v = (p: V3) => new THREE.Vector3(...p), tri = (p: THREE.Vector3): V3 => [p.x, p.y, p.z]
const SIZE = { ball: 0.42, stick: 0.2, fill: 1.25 }, STICK = { ball: 0.11, stick: 0.16, fill: 0 }

export class Scene {
  private r: THREE.WebGLRenderer; private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(32, 1, 0.1, 5000); private ctl: OrbitControls
  private atoms?: THREE.InstancedMesh; private sticks?: THREE.InstancedMesh; private halo?: THREE.InstancedMesh; private box?: THREE.LineSegments; private ruler: THREE.Line; private ghost: THREE.Mesh; private ghostStick: THREE.Mesh
  private key = new THREE.DirectionalLight(0xffffff, 1.6); private mat: THREE.MeshPhysicalMaterial; private yellow = new THREE.MeshBasicMaterial({ color: 0xffc400, side: THREE.BackSide, fog: false })
  private p!: Props; private raf = 0; private dirty = true; private dead = false; private watch: ResizeObserver; private glide: { from: THREE.Vector3; to: THREE.Vector3; a: THREE.Vector3; b: THREE.Vector3; t: number } | null = null
  private stop = new AbortController(); private label: HTMLElement; private marquee: HTMLElement; private still = matchMedia('(prefers-reduced-motion: reduce)').matches
  frames = 0

  constructor(private el: HTMLElement, private on: Events) {
    this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    this.r.setPixelRatio(Math.min(devicePixelRatio, 2)); this.r.toneMapping = THREE.NeutralToneMapping
    el.append(this.r.domElement)
    this.label = el.appendChild(Object.assign(document.createElement('div'), { className: 'ruler-label', hidden: true }))
    this.marquee = el.appendChild(Object.assign(document.createElement('div'), { className: 'marquee', hidden: true }))
    const pm = new THREE.PMREMGenerator(this.r); this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose()
    this.mat = new THREE.MeshPhysicalMaterial({ roughness: 0.34, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.25, envMapIntensity: 0.75 })
    this.cam.position.set(0, 0, 40); this.scene.add(this.cam); this.cam.add(this.key); this.key.position.set(-6, 9, 8); this.scene.fog = new THREE.Fog(0xe4e9e6, 1, 100)
    this.ctl = new OrbitControls(this.cam, this.r.domElement); this.ctl.enableDamping = !this.still; this.ctl.rotateSpeed = 1.6; this.ctl.zoomSpeed = 1.8; this.ctl.zoomToCursor = true
    this.ctl.addEventListener('change', () => this.poke())
    this.ruler = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffc400, depthTest: false })); this.ruler.renderOrder = 5; this.ruler.visible = false
    const g = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.55, roughness: 0.5 })
    this.ghost = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), g); this.ghostStick = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 12), g); this.ghost.visible = this.ghostStick.visible = false
    this.scene.add(this.ruler, this.ghost, this.ghostStick)
    this.watch = new ResizeObserver(() => this.resize()); this.watch.observe(el); this.resize(); this.pointers()
    let last = performance.now()
    const loop = () => {
      if (this.dead) return
      this.raf = requestAnimationFrame(loop)
      const spin = !!this.p?.look.spin && !this.still
      this.ctl.autoRotate = spin; this.ctl.autoRotateSpeed = 0.7
      if (this.glide) { const k = this.glide; k.t = Math.min(1, k.t + (this.still ? 1 : 0.06)); const e = 1 - (1 - k.t) ** 3; this.cam.position.lerpVectors(k.from, k.to, e); this.ctl.target.lerpVectors(k.a, k.b, e); if (k.t === 1) this.glide = null; this.poke() }
      // Set by the clock, so turning keeps up with your hand on a slow screen too.
      const now = performance.now(); this.ctl.dampingFactor = 1 - Math.exp(-0.018 * (now - last)); last = now; this.ctl.update()
      if (this.dirty) { this.dirty = false; this.draw() }
    }
    loop()
  }
  private poke() { this.dirty = true }
  private resize() { const { clientWidth: w, clientHeight: h } = this.el; if (!w || !h) return; this.r.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.poke() }
  private reach() { const c = centre(this.p.s.atoms); let R = 3; for (const a of this.p.s.atoms) R = Math.max(R, Math.hypot(...sub(a.p, c)) + 1.5); return { c, R } }

  fit(jump = false) {
    if (!this.p) return
    const { c, R } = this.reach(), half = this.cam.fov * Math.PI / 360, d = R / Math.sin(Math.min(half, Math.atan(Math.tan(half) * this.cam.aspect))) * 0.98
    const flat = !this.p.s.pbc[2] && this.p.s.cell, dir = jump ? v(flat ? [0.28, -0.62, 0.9] : [0.75, 0.42, 0.9]).normalize() : this.cam.position.clone().sub(this.ctl.target).normalize()
    this.glide = { from: this.cam.position.clone(), to: v(c).addScaledVector(dir, d), a: this.ctl.target.clone(), b: v(c), t: jump ? 1 : 0 }; this.poke()
  }
  look(axis: V3) { const { c } = this.reach(), d = this.cam.position.distanceTo(this.ctl.target); this.glide = { from: this.cam.position.clone(), to: v(c).addScaledVector(v(axis).normalize(), d), a: this.ctl.target.clone(), b: v(c), t: 0 }; this.poke() }

  update(p: Props) { const old = this.p; this.p = p
    this.r.domElement.style.cursor = p.tool === 'select' || p.tool === 'watch' ? 'grab' : 'crosshair'
    if (p.tool !== 'add') this.ghost.visible = this.ghostStick.visible = false
    this.build(!old || old.s !== p.s || old.look !== p.look || old.dark !== p.dark); this.poke() }

  /** Draws atoms in new places without going through the page. */
  show(s: Structure, bonds: Bond[], glow: Float32Array | null = null) { if (this.p) this.update({ ...this.p, s, bonds, glow }) }

  private radius(el: string) { return p_r(el, this.p.look.style) }
  private colour(el: string) { return el === 'C' ? (this.p.dark ? '#8b979a' : '#3a4447') : el === 'H' && !this.p.dark ? '#f4f6f5' : ELEMENT[el].color }
  private mesh(old: THREE.InstancedMesh | undefined, n: number, geo: () => THREE.BufferGeometry, mat: THREE.Material, detail: number) {
    if (old && old.userData.detail === detail && old.instanceMatrix.count >= n) { old.count = n; old.instanceMatrix.needsUpdate = true; if (old.instanceColor) old.instanceColor.needsUpdate = true; return old }
    if (old) { this.scene.remove(old); old.geometry.dispose(); old.dispose() }
    const m = new THREE.InstancedMesh(geo(), mat, Math.max(16, Math.ceil(n * 1.3))); m.count = n; m.frustumCulled = false; m.userData.detail = detail; this.scene.add(m); return m
  }
  private build(shape: boolean) {
    const { s, bonds, selection, marks, look, glow } = this.p, tint = (i: number) => { C.set(this.colour(s.atoms[i].el)); return glow ? heat(C, glow[i]) : C }, n = s.atoms.length, M = new THREE.Matrix4(), C = new THREE.Color(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0)
    // Fewer triangles per atom when there are more atoms.
    const detail = n > 20000 ? 1 : n > 4000 ? 2 : n > 800 ? 3 : 5
    if (shape) {
      this.atoms = this.mesh(this.atoms, n, () => new THREE.IcosahedronGeometry(1, detail), this.mat, detail)
      s.atoms.forEach((a, i) => { const r = this.radius(a.el); this.atoms!.setMatrixAt(i, M.makeScale(r, r, r).setPosition(...a.p)); this.atoms!.setColorAt(i, tint(i)) })
      const w = STICK[look.style], list = w ? bonds : [], sides = n > 8000 ? 6 : n > 2000 ? 10 : 20, A = new THREE.Vector3(), B = new THREE.Vector3(), S = new THREE.Vector3()
      this.sticks = this.mesh(this.sticks, list.length * 2, () => new THREE.CylinderGeometry(1, 1, 1, sides, 1, true), this.mat, sides)
      list.forEach((b, k) => {
        const a = s.atoms[b.i], c = s.atoms[b.j], t = s.cell ? toCart(s.cell, b.s) : [0, 0, 0] as V3, d = sub(add(c.p, t), a.p)
        A.set(...d); const L = A.length(); q.setFromUnitVectors(up, A.normalize()); S.set(w, L / 2, w)
        // Two halves, each in its own atom's colour. Across the edge of a box each half stays with its atom.
        this.sticks!.setMatrixAt(2 * k, M.compose(B.set(...a.p).addScaledVector(A, L / 4), q, S)); this.sticks!.setColorAt(2 * k, tint(b.i))
        this.sticks!.setMatrixAt(2 * k + 1, M.compose(B.set(...c.p).addScaledVector(A, -L / 4), q, S)); this.sticks!.setColorAt(2 * k + 1, tint(b.j))
      })
      if (this.box) { this.scene.remove(this.box); this.box.geometry.dispose(); (this.box.material as THREE.Material).dispose(); this.box = undefined }
      if (s.cell && look.cell) {
        const pts: V3[] = [], c = s.cell
        for (let k = 0; k < 3; k++) for (const [x, y] of [[0, 0], [0, 1], [1, 0], [1, 1]]) { const o = add(mul(c[(k + 1) % 3], x), mul(c[(k + 2) % 3], y)); if (!s.pbc.every((on, i) => on || (i === k ? false : true) || true)) continue; pts.push(o, add(o, c[k])) }
        this.box = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts.map(v)), new THREE.LineBasicMaterial({ color: this.p.dark ? 0x6f8580 : 0x7f918b, transparent: true, opacity: 0.7 })); this.scene.add(this.box)
      }
      ;(this.scene.fog as THREE.Fog).color.set(this.p.dark ? 0x16201d : 0xe4e9e6); this.mat.envMapIntensity = this.p.dark ? 0.6 : 0.75
    }
    const lit = s.atoms.filter(a => selection.has(a.id) || marks.includes(a.id))
    this.halo = this.mesh(this.halo, lit.length, () => new THREE.IcosahedronGeometry(1, 3), this.yellow, 3)
    lit.forEach((a, i) => { const r = this.radius(a.el) + (look.style === 'fill' ? 0.1 : 0.11); this.halo!.setMatrixAt(i, M.makeScale(r, r, r).setPosition(...a.p)) })
    this.halo.instanceMatrix.needsUpdate = true
    const at = marks.map(id => s.atoms.find(a => a.id === id)!).filter(Boolean)
    this.ruler.visible = at.length > 1; if (at.length > 1) { this.ruler.geometry.dispose(); this.ruler.geometry = new THREE.BufferGeometry().setFromPoints(at.map(a => v(a.p))) }
  }
  /** Text drawn beside the measuring line. */
  caption(text: string | null) { this.label.hidden = !text; this.label.textContent = text; this.poke() }

  private draw() {
    this.frames++
    if (this.p) {
      const { R } = this.reachCached(), d = this.cam.position.distanceTo(this.ctl.target), fog = this.scene.fog as THREE.Fog
      fog.near = Math.max(0.1, d - R * 0.5); fog.far = d + R * 4; this.cam.near = Math.max(0.05, d - R * 2.5); this.cam.far = d + R * 6 + 100; this.cam.updateProjectionMatrix()
    }
    this.r.render(this.scene, this.cam)
    if (!this.label.hidden && this.p.marks.length) {
      const pts = this.p.marks.map(id => this.p.s.atoms.find(a => a.id === id)).filter(a => !!a), mid = v(pts.length === 3 ? pts[1]!.p : mul(pts.reduce<V3>((s, a) => add(s, a!.p), [0, 0, 0]), 1 / (pts.length || 1))).project(this.cam)
      this.label.style.transform = `translate(${(mid.x + 1) / 2 * this.el.clientWidth + 12}px, ${(1 - mid.y) / 2 * this.el.clientHeight - 14}px)`
    }
  }
  private rc?: { s: Structure; R: number }
  private reachCached() { if (this.rc?.s !== this.p.s) this.rc = { s: this.p.s, R: this.reach().R }; return this.rc! }

  private ray(e: { clientX: number; clientY: number }) {
    const b = this.r.domElement.getBoundingClientRect(), c = new THREE.Raycaster()
    c.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), this.cam); return c.ray
  }
  private hit(e: PointerEvent): number {
    const { origin: o, direction: d } = this.ray(e), slack = e.pointerType === 'touch' ? 0.25 : 0.06; let best = Infinity, at = -1
    this.p.s.atoms.forEach((a, i) => {
      const x = a.p[0] - o.x, y = a.p[1] - o.y, z = a.p[2] - o.z, t = x * d.x + y * d.y + z * d.z; if (t < 0) return
      const r = this.radius(a.el) + slack, m = x * x + y * y + z * z - t * t; if (m > r * r) return
      const f = t - Math.sqrt(r * r - m); if (f < best) { best = f; at = i }
    })
    return at
  }
  private onPlane(e: { clientX: number; clientY: number }, through: THREE.Vector3): V3 {
    const n = this.cam.getWorldDirection(new THREE.Vector3()), p = this.ray(e).intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n, through), new THREE.Vector3()); return tri(p ?? through)
  }
  private spot(e: PointerEvent): { p: V3; on: number | null } {
    const i = this.hit(e)
    if (i < 0) return { p: this.onPlane(e, this.p.s.atoms.length ? this.ctl.target : new THREE.Vector3()), on: null }
    const a = this.p.s.atoms[i], face = tri(this.cam.getWorldDirection(new THREE.Vector3()).negate()), d = openDirection(directions(this.p.s, this.p.bonds, i), face, a.el === 'B')
    return { p: add(a.p, mul(d, ELEMENT[a.el].r + ELEMENT[this.p.el].r)), on: a.id }
  }
  private showGhost(e: PointerEvent) {
    const { p, on } = this.spot(e), r = this.radius(this.p.el), m = this.ghost.material as THREE.MeshStandardMaterial; m.color.set(this.colour(this.p.el))
    this.ghost.visible = true; this.ghost.position.set(...p); this.ghost.scale.setScalar(r); this.ghostStick.visible = on !== null
    if (on !== null) { const a = v(this.p.s.atoms.find(a => a.id === on)!.p), d = v(p).sub(a), L = d.length(), w = STICK[this.p.look.style] || 0.1; this.ghostStick.scale.set(w, L, w); this.ghostStick.position.copy(a).addScaledVector(d, 0.5); this.ghostStick.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()) }
    this.poke()
  }
  private pointers() {
    const c = this.r.domElement, opt = { signal: this.stop.signal, capture: true }
    let down: { x: number; y: number; hit: number; drag: null | { s: Structure; ids: Set<number>; start: V3; through: THREE.Vector3 }; box: boolean; moved: boolean; more: boolean; last?: Structure } | null = null
    const touches = new Set<number>()
    c.addEventListener('pointerdown', e => {
      touches.add(e.pointerId)
      if (touches.size > 1) { if (down?.last) this.on.moving(down.drag!.s); down = null; this.ctl.enabled = true; return }
      if (e.button !== 0 || !this.p) return
      this.glide = null
      const hit = this.hit(e); down = { x: e.clientX, y: e.clientY, hit, drag: null, box: false, moved: false, more: e.shiftKey || e.ctrlKey || e.metaKey }
      if (this.p.tool === 'select' && hit >= 0) {
        const id = this.p.s.atoms[hit].id, through = v(this.p.s.atoms[hit].p)
        down.drag = { s: this.p.s, ids: this.p.selection.has(id) ? new Set(this.p.selection) : new Set([id]), through, start: this.onPlane(e, through) }; this.ctl.enabled = false
      } else if (this.p.tool === 'select' && e.shiftKey) { down.box = true; this.ctl.enabled = false }
    }, opt)
    addEventListener('pointermove', e => {
      if (!down) { if (this.p?.tool === 'add' && e.target === c && e.pointerType === 'mouse') this.showGhost(e); return }
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > (e.pointerType === 'touch' ? 9 : 4)) down.moved = true
      if (!down.moved) return
      this.ghost.visible = this.ghostStick.visible = false
      if (down.drag) {
        const g = down.drag, d = sub(this.onPlane(e, g.through), g.start)
        down.last = { ...g.s, atoms: g.s.atoms.map(a => g.ids.has(a.id) ? { ...a, p: add(a.p, d) } : a) }; this.on.moving(down.last)
      } else if (down.box) {
        const b = this.el.getBoundingClientRect(), m = this.marquee.style; this.marquee.hidden = false
        m.left = Math.min(e.clientX, down.x) - b.left + 'px'; m.top = Math.min(e.clientY, down.y) - b.top + 'px'; m.width = Math.abs(e.clientX - down.x) + 'px'; m.height = Math.abs(e.clientY - down.y) + 'px'
      }
    }, opt)
    const up = (e: PointerEvent) => {
      touches.delete(e.pointerId); const d = down; down = null; this.ctl.enabled = true; this.marquee.hidden = true
      if (!d || !this.p) return
      if (e.type === 'pointercancel') { if (d.last) this.on.moving(d.drag!.s); return }
      if (d.last) return this.on.moved(d.last, [...d.drag!.ids])
      if (d.box && d.moved) {
        const b = c.getBoundingClientRect(), [x0, x1] = [d.x, e.clientX].sort((p, q) => p - q), [y0, y1] = [d.y, e.clientY].sort((p, q) => p - q), t = new THREE.Vector3()
        return this.on.box(this.p.s.atoms.filter(a => { t.set(...a.p).project(this.cam); const x = b.left + (t.x + 1) / 2 * b.width, y = b.top + (1 - t.y) / 2 * b.height; return x >= x0 && x <= x1 && y >= y0 && y <= y1 }).map(a => a.id), d.more)
      }
      if (d.moved) return
      if (this.p.tool === 'add') { const { p, on } = this.spot(e); this.ghost.visible = this.ghostStick.visible = false; return this.on.place(p, on) }
      this.on.tap(d.hit < 0 ? null : this.p.s.atoms[d.hit].id, d.more)
    }
    addEventListener('pointerup', up, opt); addEventListener('pointercancel', up, opt)
    c.addEventListener('pointerleave', () => { this.ghost.visible = this.ghostStick.visible = false; this.poke() }, opt)
  }
  /** Where an atom sits on screen, for tests. */
  where(id: number) { const a = this.p.s.atoms.find(a => a.id === id); if (!a) return null; const t = v(a.p).project(this.cam), b = this.r.domElement.getBoundingClientRect(); return { x: b.left + (t.x + 1) / 2 * b.width, y: b.top + (1 - t.y) / 2 * b.height } }
  /** Which atom you'd touch at a point, and how many bonds are drawn, for tests. */
  at(x: number, y: number) { const i = this.hit({ clientX: x, clientY: y, pointerType: 'mouse' } as PointerEvent); return i < 0 ? null : this.p.s.atoms[i].id }
  bonds() { return this.p.bonds.length }
  picture(): string { this.draw(); return this.r.domElement.toDataURL('image/png') }
  /** Turns the model for `ms` and reports frames per second. */
  async benchmark(ms = 3000) { let n = 0; const t = performance.now(), gl = this.r.getContext(), px = new Uint8Array(4); while (performance.now() - t < ms) { await new Promise(requestAnimationFrame); this.cam.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.02); this.cam.lookAt(this.ctl.target); this.draw(); /* waits for the card to finish */ gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); n++ } return n / ((performance.now() - t) / 1000) }
  /** The graphics card the browser says it's using. */
  card() { const gl = this.r.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); return String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) }
  dispose() { this.dead = true; cancelAnimationFrame(this.raf); this.stop.abort(); this.watch.disconnect(); this.ctl.dispose(); for (const m of [this.atoms, this.sticks, this.halo]) { m?.geometry.dispose(); m?.dispose() } this.r.dispose(); this.el.replaceChildren() }
}
const HOT = [[0.15, '#7a2f8f'], [0.35, '#d8374a'], [0.6, '#ff8a1f'], [0.95, '#ffc21a']].map(([t, c]) => [t, new THREE.Color(c as string)] as [number, THREE.Color])
/** Blends an atom's own colour towards purple, red, orange and yellow. */
function heat(c: THREE.Color, t: number) { let at = 0, from: THREE.Color | null = null; for (const [q, to] of HOT) { if (t < q) return from ? c.copy(from).lerp(to, (t - at) / (q - at)) : c.lerp(to, t / q); at = q; from = to } return c.copy(from!) }
const p_r = (el: string, style: Look['style']) => style === 'stick' ? SIZE.stick : (style === 'fill' ? SIZE.fill : SIZE.ball) * Math.max(0.45, style === 'fill' ? ELEMENT[el].r : 0.35 + ELEMENT[el].r * 0.6)
