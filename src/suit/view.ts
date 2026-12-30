import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { armour, forge, type Body, type PieceId, type Place, type Role } from './armour'
import type { Surface } from './shell'

export interface Look { on: PieceId[]; colours: Record<Role, string>; apart: number; chosen: PieceId | null; dark: boolean }
const matrix = ([x, y, z, o]: Place, mirror: boolean) => { const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(...x), new THREE.Vector3(...y), new THREE.Vector3(...z)).setPosition(...o); return mirror ? new THREE.Matrix4().makeScale(-1, 1, 1).multiply(m) : m }
function skin({ at, box: [a0, a1, b0, b1] }: Surface) {
  const n = 40, pts: number[] = [], idx: number[] = []
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) pts.push(...at(a0 + (a1 - a0) * i / n, b0 + (b1 - b0) * j / n))
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * (n + 1) + i, u = k + n + 1; idx.push(k, k + 1, u + 1, k, u + 1, u) }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.setIndex(idx); g.computeVertexNormals(); return g
}
/** Metal that can grow into place: small cells switch on one by one behind a glowing edge. */
function metal(o: THREE.MeshPhysicalMaterialParameters, grow: { value: number }) {
  const m = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, ...o })
  m.onBeforeCompile = s => {
    s.uniforms.grow = grow
    s.vertexShader = 'attribute float wait;varying float vWait;varying vec3 vSpot;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWait=wait;vSpot=position;')
    s.fragmentShader = 'uniform float grow;varying float vWait;varying vec3 vSpot;float cell(vec3 p){p=floor(p/7.);return fract(sin(dot(p,vec3(12.99,78.23,37.72)))*43758.5);}\n' +
      s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nfloat late=grow*1.25-vWait-cell(vSpot)*.2;if(grow<1.&&late<0.)discard;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif(grow<1.)totalEmissiveRadiance+=vec3(.35,.8,1.)*2.2*smoothstep(.05,0.,late);')
  }
  return m
}

export class SuitView {
  private r: THREE.WebGLRenderer; private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(28, 1, 10, 30000); private ctl: OrbitControls
  private parts = new THREE.Group(); private figure = new THREE.Group(); private floor: THREE.Mesh; private grow = { value: 1 }; private still = matchMedia('(prefers-reduced-motion: reduce)').matches
  private mats: Record<Role, THREE.MeshPhysicalMaterial>; private lit: Record<Role, THREE.MeshPhysicalMaterial>; private cloth = new THREE.MeshPhysicalMaterial({ color: 0x24272b, roughness: 0.75, side: THREE.DoubleSide })
  private raf = 0; private dirty = true; private born = 0; private turn = 0; private tall = 1780; private look!: Look; private watch: ResizeObserver; private stop = new AbortController(); private dive: { t: number; to: THREE.Vector3; done: () => void } | null = null

  constructor(private el: HTMLElement, tap: (p: PieceId | null) => void) {
    this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }); this.r.setPixelRatio(Math.min(devicePixelRatio, 2)); this.r.toneMapping = THREE.NeutralToneMapping
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.VSMShadowMap; el.append(this.r.domElement)
    const pm = new THREE.PMREMGenerator(this.r); this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture; pm.dispose()
    const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(-1100, 4200, 2000); key.target.position.set(0, 900, 0); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0006; key.shadow.normalBias = 6
    Object.assign(key.shadow.camera, { left: -1700, right: 1700, top: 1700, bottom: -1700, near: 500, far: 8000 })
    const rim = new THREE.DirectionalLight(0xbcd8ff, 1.6); rim.position.set(2200, 1800, -2600)
    const make = (glow: number) => ({ main: metal({ metalness: 0.72, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.18, emissive: 0xffc400, emissiveIntensity: glow }, this.grow), trim: metal({ metalness: 0.85, roughness: 0.32, clearcoat: 0.3, emissive: 0xffc400, emissiveIntensity: glow }, this.grow), light: metal({ color: 0xffffff, roughness: 0.4, emissive: 0xffffff, emissiveIntensity: 1.5 }, this.grow) })
    this.mats = make(0); this.lit = make(0.28)
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(1500, 64), new THREE.ShadowMaterial({ opacity: 0.28 })); this.floor.rotation.x = -Math.PI / 2; this.floor.receiveShadow = true
    this.scene.add(key, key.target, rim, this.parts, this.figure, this.floor)
    this.ctl = new OrbitControls(this.cam, this.r.domElement); this.ctl.enableDamping = !this.still; this.ctl.minDistance = 350; this.ctl.maxDistance = 9000; this.ctl.maxPolarAngle = Math.PI * 0.56; this.ctl.addEventListener('change', () => { this.dirty = true })
    let down: [number, number] | null = null; const c = this.r.domElement, opt = { signal: this.stop.signal }
    c.addEventListener('pointerdown', e => { down = down || !e.isPrimary ? null : [e.clientX, e.clientY] }, opt)
    c.addEventListener('pointercancel', () => { down = null }, opt)
    c.addEventListener('pointerup', e => { const d = down; down = null; if (d && Math.hypot(e.clientX - d[0], e.clientY - d[1]) < 8) tap(this.at(e.clientX, e.clientY)) }, opt)
    this.watch = new ResizeObserver(() => { const { clientWidth: w, clientHeight: h } = el; if (!w || !h) return; const first = this.cam.aspect === 1; this.r.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.dirty = true; if (first) this.home() }); this.watch.observe(el)
    let last = performance.now(); const loop = () => {
      this.raf = requestAnimationFrame(loop)
      const now = performance.now(), n = (now - last) * 0.06; last = now // Sixtieths of a second gone by, so slow computers don't get slow motion.
      if (this.grow.value < 1) { this.grow.value = Math.min(1, (performance.now() - this.born) / 4200); this.dirty = true }
      for (const m of this.parts.children) if (m.userData.slide > 0) { m.userData.slide = m.userData.slide < 0.01 ? 0 : m.userData.slide * 0.84 ** n; this.put(m) } // A new piece slides on.
      if (this.dive) { const d = this.dive; d.t += 0.03 * n; this.cam.position.lerp(d.to, 1 - 0.88 ** n); this.ctl.target.lerp(d.to, 1 - 0.8 ** n); this.dirty = true; if (d.t >= 1) { this.dive = null; d.done(); return } }
      this.ctl.update(); if (this.dirty) { this.dirty = false; this.r.render(this.scene, this.cam) }
    }
    loop()
  }
  private clear(g: THREE.Group) { for (const m of g.children as THREE.Mesh[]) m.geometry.dispose(); g.clear() }
  /** Rebuilds every part for someone's measurements, a few at a time so the page keeps moving. False if a newer size took over. */
  async fit(body: Body): Promise<boolean> {
    const turn = ++this.turn, first = !this.parts.children.length; this.clear(this.figure); const old = [...this.parts.children] as THREE.Mesh[], fresh: THREE.Mesh[] = [], { parts, limbs, light } = armour(body), heart = new THREE.Vector3(...light), H = body.height * 10; this.tall = H; if (first) this.home()
    for (const l of limbs) { const g = skin(l.surface); for (const flip of l.pair ? [false, true] : [false]) { const m = new THREE.Mesh(g, this.cloth); m.applyMatrix4(matrix(l.place, flip)); m.castShadow = m.receiveShadow = true; this.figure.add(m) } }
    let since = performance.now(); for (const p of parts) {
      if (performance.now() - since > 30) { await new Promise(r => setTimeout(r)); since = performance.now(); if (turn !== this.turn) { for (const m of fresh) m.geometry.dispose(); return false } }
      const m = forge(p), raw = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(m.points.flat(), 3)); raw.setIndex(m.faces.flat())
      const base = toCreasedNormals(raw, 0.42); raw.dispose()
      for (const flip of p.pair ? [false, true] : [false]) {
        const g = flip ? base.clone() : base, M = matrix(p.place, flip), pos = g.getAttribute('position'), v = new THREE.Vector3(), wait = new Float32Array(pos.count)
        for (let i = 0; i < pos.count; i++) wait[i] = v.fromBufferAttribute(pos, i).applyMatrix4(M).distanceTo(heart) / (H * 0.8)
        g.setAttribute('wait', new THREE.BufferAttribute(wait, 1)); g.computeBoundingBox()
        const mesh = new THREE.Mesh(g, this.mats[p.role]), mid = g.boundingBox!.getCenter(v).clone().applyMatrix4(M), axis = p.pair ? (flip ? -1 : 1) * p.place[3][0] : 0, leg = p.pair && mid.y < H * 0.5
        mesh.applyMatrix4(M); mesh.castShadow = mesh.receiveShadow = true
        const away = new THREE.Vector3(mid.x - axis, 0, mid.z - p.place[3][2] * 0.4).normalize().multiplyScalar(150); away.x += Math.sign(axis) * (leg ? 90 : p.pair ? 130 : 0); away.y = (mid.y - H * 0.6) * 0.16
        mesh.userData = { piece: p.piece, role: p.role, home: mesh.position.clone(), away, slide: 0 }; fresh.push(mesh)
      }
    }
    for (const m of old) { this.parts.remove(m); m.geometry.dispose() } this.parts.add(...fresh); if (this.look) this.show(this.look); this.dirty = true; return true
  }
  show(l: Look) {
    this.look = l; for (const set of [this.mats, this.lit]) { set.main.color.set(l.colours.main); set.trim.color.set(l.colours.trim); set.light.emissive.set(l.colours.light) }
    for (const m of this.parts.children as THREE.Mesh[]) { const d = m.userData; const on = l.on.includes(d.piece); if (on && !m.visible && !this.still && d.shown !== undefined) d.slide = 1; d.shown = m.visible = on; m.material = (d.piece === l.chosen ? this.lit : this.mats)[d.role as Role]; this.put(m) }
    this.cloth.color.set(l.dark ? 0x3b4046 : 0x2a2d31); this.scene.environmentIntensity = l.dark ? 0.75 : 1; this.dirty = true
  }
  private put(m: THREE.Object3D) { m.position.copy(m.userData.home).addScaledVector(m.userData.away, this.look.apart + m.userData.slide * 1.6); this.dirty = true }
  /** Grows the armour over the body, starting at the chest light. */
  suitUp() { if (this.still) return; this.grow.value = 0; this.born = performance.now(); this.dirty = true }
  home() { const h = this.tall * 1.12, half = this.cam.fov * Math.PI / 360, d = Math.max(h / 2 / Math.tan(half), this.tall * 0.36 / Math.tan(half) / this.cam.aspect); this.ctl.target.set(0, this.tall * 0.5, 0); this.cam.position.set(d * 0.42, this.tall * 0.62, d * 0.95); this.dirty = true }
  /** Flies the camera into a piece, then calls back. */
  zoomIn(piece: PieceId | null, done: () => void) {
    const m = (this.parts.children as THREE.Mesh[]).find(m => m.visible && m.userData.piece === (piece ?? 'chest')) ?? (this.parts.children as THREE.Mesh[]).find(m => m.visible)
    if (!m || this.still) return done(); this.dive = { t: 0, to: new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3()), done }; this.ctl.minDistance = 1
  }
  private at(x: number, y: number): PieceId | null {
    const b = this.r.domElement.getBoundingClientRect(), c = new THREE.Raycaster(); c.setFromCamera(new THREE.Vector2((x - b.left) / b.width * 2 - 1, 1 - (y - b.top) / b.height * 2), this.cam)
    return c.intersectObjects(this.parts.children.filter(m => m.visible), false)[0]?.object.userData.piece ?? null
  }
  /** Where a piece sits on screen, for tests. */
  where(piece: PieceId) { const m = this.parts.children.find(m => m.userData.piece === piece)!, p = new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3()).project(this.cam), b = this.r.domElement.getBoundingClientRect(); return { x: b.left + (p.x + 1) / 2 * b.width, y: b.top + (1 - p.y) / 2 * b.height } }
  picture() { this.r.render(this.scene, this.cam); return this.r.domElement.toDataURL('image/png') }
  triangles() { return this.r.info.render.triangles }
  dispose() { this.turn++; cancelAnimationFrame(this.raf); this.stop.abort(); this.watch.disconnect(); this.ctl.dispose(); this.clear(this.parts); this.clear(this.figure); this.r.dispose(); this.el.replaceChildren() }
}
