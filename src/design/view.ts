import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { V3 } from '../core/structure'
import type { Kernel, Skin } from './kernel'
import type { Shape } from './shapes'

export type Handle = 'move' | 'turn' | 'size'
export interface Hands { choose: (id: number | null) => void; move: (id: number, at: V3) => void; turn: (id: number, turn: V3, at: V3) => void; size: (id: number, from: Shape, by: V3) => void; done: () => void }
const RAD = Math.PI / 180, spin = new THREE.Euler()
const place = (o: THREE.Object3D, s: Shape) => { o.position.set(...s.at); o.quaternion.setFromEuler(spin.set(s.turn[0] * RAD, s.turn[1] * RAD, s.turn[2] * RAD, 'ZYX')) }
/** Cut faces and unnamed parts of a build in its own colours. */
const PLAIN = '#a9adb1'
const snap = (v: number, to: number) => Math.round(v / to) * to
/** Puts each triangle's own colour on its corners. */
function dye(g: THREE.BufferGeometry, { paint = [] }: Skin) {
  const n = g.attributes.position.count, out = new Float32Array(n * 3), c = new THREE.Color()
  paint.forEach(([hex, from], i) => { c.set(hex ?? PLAIN); for (let v = from * 3; v < (paint[i + 1]?.[1] ?? n / 3) * 3; v++) c.toArray(out, v * 3) })
  g.setAttribute('color', new THREE.BufferAttribute(out, 3))
}
type Body = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>

export class DesignView {
  private r: THREE.WebGLRenderer; private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(32, 1, 1, 8000); private ctl: OrbitControls; private gizmo: TransformControls; private grip = new THREE.Object3D()
  private bodies = new Map<number, Body>(); private bed = new THREE.Group(); private floor: THREE.Mesh; private edge = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffc400, depthTest: false, transparent: true })); private edged: Skin | null = null
  private shapes: Shape[] = []; private chosen: number | null = null; private dirty = true; private raf = 0; private watch: ResizeObserver; private stop = new AbortController(); private wide = [0, 0]; private from: Shape | null = null; private started = false
  /** Hides the holes, so you see what you'd get. */
  done = false

  constructor(private el: HTMLElement, private kernel: Kernel, private hands: Hands) {
    this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }); this.r.setPixelRatio(Math.min(devicePixelRatio, 2)); this.r.toneMapping = THREE.NeutralToneMapping; this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap
    const c = this.r.domElement, touch = matchMedia('(pointer: coarse)').matches, opt = { signal: this.stop.signal }; el.append(c); this.cam.up.set(0, 0, 1)
    const pm = new THREE.PMREMGenerator(this.r); this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture; pm.dispose()
    const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(-160, -220, 420); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.normalBias = 0.4; Object.assign(key.shadow.camera, { left: -260, right: 260, top: 260, bottom: -260, near: 10, far: 1200 })
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), new THREE.ShadowMaterial({ opacity: 0.2 })); this.floor.receiveShadow = true; this.floor.position.z = -0.05; this.edge.renderOrder = 3
    // The order matters: the handles get a touch first, then the shapes, and turning the view gets what's left.
    this.gizmo = new TransformControls(this.cam, c); this.gizmo.setSize(touch ? 1.15 : 0.85); this.gizmo.translationSnap = 1; this.gizmo.rotationSnap = 15 * RAD
    this.gizmo.addEventListener('change', () => { this.dirty = true })
    this.gizmo.addEventListener('dragging-changed', e => { this.ctl.enabled = !e.value; this.from = e.value ? this.shapes.find(s => s.id === this.chosen) ?? null : null; if (!e.value) { this.hands.done(); this.hold() } })
    this.gizmo.addEventListener('objectChange', () => {
      const s = this.from, g = this.grip; if (!s) return
      if (this.gizmo.mode === 'translate') this.hands.move(s.id, g.position.toArray().map(v => snap(v, 0.1)) as V3)
      else if (this.gizmo.mode === 'rotate') { spin.setFromQuaternion(g.quaternion, 'ZYX'); this.hands.turn(s.id, [spin.x, spin.y, spin.z].map(v => snap(v / RAD, 0.1)) as V3, s.at) }
      else this.hands.size(s.id, s, g.scale.toArray().map(Math.abs) as V3)
    })
    let drag: { id: number; plane: THREE.Plane; off: THREE.Vector3; x: number; y: number; moved: boolean; pointer: number } | null = null, tap: [number, number] | null = null
    const ray = new THREE.Raycaster(), aim = (e: PointerEvent) => { const b = c.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), this.cam); return ray }
    c.addEventListener('pointerdown', e => {
      if (this.gizmo.dragging || e.button > 0) return
      if (!e.isPrimary) { tap = null; return }
      tap = [e.clientX, e.clientY]; const hit = aim(e).intersectObjects([...this.bodies.values()].filter(b => b.visible), false)[0]; if (!hit) return
      const id = hit.object.userData.id as number, s = this.shapes.find(s => s.id === id)!
      drag = { id, plane: new THREE.Plane(new THREE.Vector3(0, 0, 1), -hit.point.z), off: hit.point.clone().sub(new THREE.Vector3(...s.at)), x: e.clientX, y: e.clientY, moved: false, pointer: e.pointerId }; this.ctl.enabled = false; c.setPointerCapture(e.pointerId)
    }, opt)
    c.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.pointer) return
      if (!drag.moved) { if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 7) return; drag.moved = true; this.hands.choose(drag.id) }
      const p = aim(e).ray.intersectPlane(drag.plane, new THREE.Vector3()), s = this.shapes.find(s => s.id === drag!.id); if (!p || !s) return
      p.sub(drag.off); const at: V3 = [Math.max(-300, Math.min(300, Math.round(p.x))), Math.max(-300, Math.min(300, Math.round(p.y))), s.at[2]]; if (at[0] !== s.at[0] || at[1] !== s.at[1]) this.hands.move(s.id, at)
    }, opt)
    const end = (e: PointerEvent) => { const d = drag, t = tap; if (!e.isPrimary) return; drag = tap = null; if (d) this.ctl.enabled = true; if (d?.moved) return this.hands.done(); if (e.type === 'pointerup' && t && !this.gizmo.dragging && Math.hypot(e.clientX - t[0], e.clientY - t[1]) < 7) this.hands.choose(d?.id ?? null) }
    c.addEventListener('pointerup', end, opt); c.addEventListener('pointercancel', end, opt)
    this.ctl = new OrbitControls(this.cam, c); this.ctl.enableDamping = !matchMedia('(prefers-reduced-motion: reduce)').matches; this.ctl.minDistance = 20; this.ctl.maxDistance = 2500; this.ctl.addEventListener('change', () => { this.dirty = true })
    this.scene.add(key, this.bed, this.floor, this.edge, this.grip, this.gizmo.getHelper())
    this.watch = new ResizeObserver(() => { const { clientWidth: w, clientHeight: h } = el; if (!w || !h) return; this.r.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.dirty = true; if (this.shapes.length && !this.started) this.home() }); this.watch.observe(el)
    const loop = () => { this.raf = requestAnimationFrame(loop); this.ctl.update(); if (this.dirty) { this.dirty = false; this.r.render(this.scene, this.cam) } }; loop()
  }
  /** The printer's bed, with a line every 10 mm. */
  printer(w: number, d: number, dark: boolean) {
    for (const o of this.bed.children as THREE.LineSegments[]) { o.geometry.dispose(); (o.material as THREE.Material).dispose() } this.bed.clear(); this.wide = [w, d]
    const lines = (step: number, opacity: number) => { const p: number[] = [], x = w / 2, y = d / 2, n = Math.floor(x / step), m = Math.floor(y / step); for (let i = -n; i <= n; i++) p.push(i * step, -y, 0, i * step, y, 0); for (let i = -m; i <= m; i++) p.push(-x, i * step, 0, x, i * step, 0); if (step > 10) p.push(-x, -y, 0, x, -y, 0, x, -y, 0, x, y, 0, x, y, 0, -x, y, 0, -x, y, 0, -x, -y, 0); this.bed.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)), new THREE.LineBasicMaterial({ color: dark ? 0xffffff : 0x24272b, transparent: true, opacity, depthWrite: false }))) }
    lines(10, 0.09); lines(50, 0.2); this.dirty = true
  }
  show(shapes: Shape[], chosen: number | null, handle: Handle) {
    this.shapes = shapes; this.chosen = chosen; const skins = this.kernel.draw(shapes)
    for (const [id, b] of this.bodies) if (!shapes.some(s => s.id === id)) { b.geometry.dispose(); b.material.dispose(); this.scene.remove(b); this.bodies.delete(id) }
    shapes.forEach((s, i) => {
      const skin = skins[i]; let b = this.bodies.get(s.id)
      if (!b) { b = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.05, polygonOffset: true })); b.userData.id = s.id; this.bodies.set(s.id, b); this.scene.add(b) }
      if (b.userData.skin !== skin) { b.geometry.dispose(); const raw = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(skin.points, 3)); raw.setIndex(new THREE.BufferAttribute(skin.faces, 1)); b.geometry = toCreasedNormals(raw, 0.45); raw.dispose(); if (s.model) dye(b.geometry, skin); b.userData.skin = skin }
      if (skin.loose) place(b, s); else { b.position.set(0, 0, 0); b.quaternion.identity() }
      b.scale.set(...(skin.unit ? s.size.map((v, k) => v / (skin.unit![k] || 1)) as V3 : [1, 1, 1] as V3))
      const m = b.material; const own = !!s.own && !s.hole, side = this.kernel.open(s) ? THREE.DoubleSide : THREE.FrontSide; if (m.transparent !== s.hole || m.vertexColors !== own || m.side !== side) { m.transparent = s.hole; m.vertexColors = own; m.side = side; m.needsUpdate = true } m.opacity = s.hole ? 0.28 : 1; m.depthWrite = !s.hole; m.color.set(s.hole ? 0x8b9298 : own ? 0xffffff : s.colour)
      // Two shapes with faces in the same place would flicker, so each sits a hair further back than the last.
      m.polygonOffsetFactor = s.hole ? -2 : 1; m.polygonOffsetUnits = s.hole ? -2 : 1 + i; b.castShadow = b.receiveShadow = !s.hole; b.visible = !(s.hole && this.done); b.renderOrder = s.hole ? 2 : 0
    })
    const at = shapes.findIndex(s => s.id === chosen); this.edge.visible = at >= 0 && !this.done
    if (at >= 0) { const s = shapes[at]; if (s.model) { this.edge.geometry.dispose(); this.edge.geometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(...s.size)); this.edged = null; place(this.edge, s) } else { if (this.edged !== skins[at]) { this.edge.geometry.dispose(); this.edge.geometry = new THREE.EdgesGeometry(this.bodies.get(chosen!)!.geometry, 25); this.edged = skins[at] } const b = this.bodies.get(chosen!)!; this.edge.position.copy(b.position); this.edge.quaternion.copy(b.quaternion) } }
    this.gizmo.setMode(handle === 'move' ? 'translate' : handle === 'turn' ? 'rotate' : 'scale'); this.gizmo.setSpace(handle === 'size' ? 'local' : 'world'); if (!this.gizmo.dragging) this.hold()
    this.dirty = true; if (!this.started && this.cam.aspect !== 1) this.home()
  }
  /** Puts the handles on the chosen shape. */
  private hold() { const s = this.shapes.find(s => s.id === this.chosen); if (!s || this.done) this.gizmo.detach(); else { place(this.grip, s); this.grip.scale.set(1, 1, 1); this.gizmo.attach(this.grip) } this.dirty = true }
  /** Looks at everything, or at the whole bed if it's empty. */
  home() {
    const box = new THREE.Box3(); this.scene.updateMatrixWorld(); for (const s of this.shapes) if (!s.hole) box.expandByObject(this.bodies.get(s.id)!)
    if (box.isEmpty()) box.set(new THREE.Vector3(-this.wide[0] / 2, -this.wide[1] / 2, 0), new THREE.Vector3(this.wide[0] / 2, this.wide[1] / 2, 10))
    const ball = box.getBoundingSphere(new THREE.Sphere()), half = this.cam.fov * RAD / 2, d = Math.max(ball.radius, 15) * 1.25 / Math.sin(Math.min(half, Math.atan(Math.tan(half) * this.cam.aspect)))
    const way = this.started ? this.cam.position.clone().sub(this.ctl.target) : new THREE.Vector3(0.45, -0.85, 0.62) // Keeps the angle you're looking from.
    this.ctl.target.copy(ball.center); this.cam.position.copy(ball.center).add(way.normalize().multiplyScalar(d)); this.started = true; this.dirty = true
  }
  /** Where a spot is on screen, for tests. */
  where(p: V3) { this.cam.updateMatrixWorld(); const v = new THREE.Vector3(...p).project(this.cam), b = this.r.domElement.getBoundingClientRect(); return { x: b.left + (v.x + 1) / 2 * b.width, y: b.top + (1 - v.y) / 2 * b.height } }
  dispose() { cancelAnimationFrame(this.raf); this.stop.abort(); this.watch.disconnect(); this.gizmo.detach(); this.gizmo.dispose(); this.ctl.dispose(); for (const b of this.bodies.values()) { b.geometry.dispose(); b.material.dispose() } this.edge.geometry.dispose(); this.scene.environment?.dispose(); this.r.dispose(); this.el.replaceChildren() }
}
