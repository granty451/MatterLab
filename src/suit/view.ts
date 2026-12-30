import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { fitted, grown, shape, tailor, type Body, type Flesh, type Kit, type PieceId, type Role } from './armour'
import art from './person.webp?url'

export interface Look { on: PieceId[]; colours: Record<Role, string>; apart: number; chosen: PieceId | null; dark: boolean }
type Metal = Role | 'dark'
/** A photo studio to reflect: a dim room with soft strip lights, which is what makes curved metal look like metal. */
function studio() {
  const s = new THREE.Scene(), box = new THREE.BoxGeometry(), add = (x: number, y: number, z: number, w: number, h: number, d: number, light: number, tint = 0xffffff) => { const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(light), side: THREE.DoubleSide })); m.position.set(x, y, z); m.scale.set(w, h, d); s.add(m) }
  add(0, 0, 0, 20, 12, 20, 0.16); add(0, -5.9, 0, 19, 0.1, 19, 0.3); add(0, 5.8, 1, 7, 0.1, 5, 4.5); add(-8, 1.5, 5, 0.1, 8, 2, 8); add(-7.5, 1, -5, 0.1, 7, 1, 6, 0xdfeaff); add(8.5, 1.5, 2, 0.1, 8, 1.1, 7, 0xeaf2ff); add(5, 1, -8.5, 2.4, 8, 0.1, 7, 0xd6e6ff); add(1.5, 2.5, 9, 3.4, 1.6, 0.1, 2.5, 0xfff4e6); return s
}
const NOISE = 'float grain(vec3 p){return fract(sin(dot(p,vec3(12.99,78.23,37.72)))*43758.5);}float cloud(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(grain(i),grain(i+vec3(1,0,0)),f.x),mix(grain(i+vec3(0,1,0)),grain(i+vec3(1,1,0)),f.x),f.y),mix(mix(grain(i+vec3(0,0,1)),grain(i+vec3(1,0,1)),f.x),mix(grain(i+vec3(0,1,1)),grain(i+vec3(1,1,1)),f.x),f.y),f.z);}\n'
/** Darkens reflections and soft light in the gaps, from the shadows worked out in Blender. */
const GAPS = '#include <aomap_fragment>\nreflectedLight.indirectDiffuse*=vOpen;reflectedLight.indirectSpecular*=mix(.12,1.,vOpen);reflectedLight.directSpecular*=mix(.35,1.,vOpen);\n#ifdef USE_CLEARCOAT\nclearcoatSpecularIndirect*=mix(.12,1.,vOpen);\n#endif'
/** Metal that can grow into place: small cells switch on one by one behind a glowing edge. Paint is thinner on the corners, and nothing is perfectly smooth. */
function metal(o: THREE.MeshPhysicalMaterialParameters, grow: { value: number }, rub = 0, brushed = 0) {
  const m = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, ...o })
  m.onBeforeCompile = s => {
    s.uniforms.grow = grow
    s.vertexShader = 'attribute float wait,worn;attribute vec4 facing;varying float vWait,vOpen,vWorn;varying vec3 vSpot;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWait=wait;vSpot=position;vOpen=facing.w;vWorn=worn;')
    s.fragmentShader = 'uniform float grow;varying float vWait,vOpen,vWorn;varying vec3 vSpot;\n' + NOISE +
      s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nfloat late=grow*1.25-vWait-grain(floor(vSpot/7.))*.2;if(grow<1.&&late<0.)discard;')
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nfloat patchy=cloud(vSpot*.035)*.6+cloud(vSpot*.16)*.4;float bare=smoothstep(.7,1.,vWorn)*smoothstep(.45,.8,cloud(vSpot*.6)*.6+patchy*.5)*${rub.toFixed(2)};diffuseColor.rgb=mix(diffuseColor.rgb*(.95+.1*patchy),vec3(.7,.69,.67),bare);roughnessFactor=clamp(roughnessFactor+(patchy-.5)*.07+(cloud(vSpot*vec3(1.6,.035,1.6))-.5)*${brushed.toFixed(2)}+bare*.1+(1.-vOpen)*.25,.06,1.);`)
        .replace('#include <aomap_fragment>', GAPS)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif(grow<1.)totalEmissiveRadiance+=vec3(.35,.8,1.)*2.2*smoothstep(.05,0.,late);')
  }
  return m
}
/** Woven cloth: fine ribs that fade out before they get too small to draw. */
function cloth(o: THREE.MeshPhysicalMaterialParameters) {
  const m = new THREE.MeshPhysicalMaterial(o)
  m.onBeforeCompile = s => {
    s.vertexShader = 'attribute vec4 facing;varying float vOpen;varying vec3 vSpot,vWay;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot=position;vOpen=facing.w;vWay=facing.xyz;')
    s.fragmentShader = 'varying float vOpen;varying vec3 vSpot,vWay;float hex(vec2 p){p/=5.;vec2 r=vec2(1.,1.732),h=r*.5,a=mod(p,r)-h,b=mod(p-h,r)-h,g=dot(a,a)<dot(b,b)?a:b;g=abs(g);return .5-max(dot(g,vec2(.5,.866)),g.x);}\n' + s.fragmentShader
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nvec3 k=pow(abs(normalize(vWay)),vec3(6.));k/=k.x+k.y+k.z;float seam=k.x*hex(vSpot.zy)+k.y*hex(vSpot.xz)+k.z*hex(vSpot.xy),fine=1.-smoothstep(.6,2.2,length(fwidth(vSpot))),line=(1.-smoothstep(.02,.09,seam))*fine;diffuseColor.rgb*=1.-.55*line;roughnessFactor=mix(roughnessFactor,.95,line);')
      .replace('#include <aomap_fragment>', GAPS)
  }
  return m
}

/** A round glow that fades out, for the lights. */
function soft() { const c = document.createElement('canvas'), n = c.width = c.height = 128, g = c.getContext('2d')!, r = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); for (const [at, a] of [[0, 1], [0.18, 0.75], [0.42, 0.22], [1, 0]]) r.addColorStop(at, `rgba(255,255,255,${a})`); g.fillStyle = r; g.fillRect(0, 0, n, n); return new THREE.CanvasTexture(c) }

export class SuitView {
  private r: THREE.WebGLRenderer; private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(28, 1, 10, 30000); private ctl: OrbitControls
  private parts = new THREE.Group(); private figure = new THREE.Group(); private floor: THREE.Mesh; private grow = { value: 1 }; private still = matchMedia('(prefers-reduced-motion: reduce)').matches
  private mats: Record<Metal, THREE.MeshPhysicalMaterial>; private lit: Record<Metal, THREE.MeshPhysicalMaterial>; private flesh: Record<Flesh['kind'], THREE.Material>; private sole = 0
  private halo = new THREE.SpriteMaterial({ map: soft(), transparent: true, depthWrite: false, opacity: 0.8 })
  private raf = 0; private dirty = true; private born = 0; private turn = 0; private tall = 1780; private look!: Look; private watch: ResizeObserver; private stop = new AbortController(); private dive: { t: number; to: THREE.Vector3; done: () => void } | null = null

  constructor(private el: HTMLElement, tap: (p: PieceId | null) => void) {
    this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }); this.r.setPixelRatio(Math.min(devicePixelRatio, 2)); this.r.toneMapping = THREE.ACESFilmicToneMapping
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.VSMShadowMap; this.r.shadowMap.autoUpdate = false; // Shadows only change when something moves, not when you look round.
    el.append(this.r.domElement)
    const pm = new THREE.PMREMGenerator(this.r); this.scene.environment = pm.fromScene(studio(), 0.02).texture; pm.dispose()
    const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(-1100, 4200, 2000); key.target.position.set(0, 900, 0); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0006; key.shadow.normalBias = 6
    Object.assign(key.shadow.camera, { left: -1700, right: 1700, top: 1700, bottom: -1700, near: 500, far: 8000 })
    const rim = new THREE.DirectionalLight(0xbcd8ff, 1.6); rim.position.set(2200, 1800, -2600)
    const glow = (k: number) => ({ emissive: 0xffc400, emissiveIntensity: k }), make = (k: number) => ({ main: metal({ metalness: 0.88, roughness: 0.33, clearcoat: 0.55, clearcoatRoughness: 0.1, ...glow(k) }, this.grow, 0.05), trim: metal({ metalness: 1, roughness: 0.3, clearcoat: 0.15, clearcoatRoughness: 0.2, ...glow(k) }, this.grow, 0.05, 0.26), dark: metal({ color: 0x24272b, metalness: 0.9, roughness: 0.42, ...glow(k) }, this.grow), light: metal({ color: 0xffffff, roughness: 0.4, emissive: 0xffffff, emissiveIntensity: 1.15 }, this.grow) })
    this.mats = make(0); this.lit = make(0.28)
    const map = new THREE.TextureLoader().load(art, () => { this.dirty = true }); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8
    this.flesh = { cloth: cloth({ color: 0x24272c, roughness: 0.62, sheen: 0.5, sheenRoughness: 0.5, sheenColor: 0x4a5058 }), glove: cloth({ color: 0x2b2e32, roughness: 0.42, metalness: 0.7 }), skin: new THREE.MeshPhysicalMaterial({ map, roughness: 0.56, sheen: 0.35, sheenRoughness: 0.6, sheenColor: 0xff9a80, envMapIntensity: 0.8 }), eye: new THREE.MeshPhysicalMaterial({ map, roughness: 0.08, alphaTest: 0.5 }), cut: new THREE.MeshPhysicalMaterial({ map, roughness: 0.75, transparent: true, alphaTest: 0.06, side: THREE.DoubleSide, envMapIntensity: 0.6 }) }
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
      if (this.grow.value < 1) { this.grow.value = Math.min(1, (performance.now() - this.born) / 4200); this.bare(); this.dirty = true }
      for (const m of this.parts.children) if (m.userData.slide > 0) { m.userData.slide = m.userData.slide < 0.01 ? 0 : m.userData.slide * 0.84 ** n; this.put(m) } // A new piece slides on.
      if (this.dive) { const d = this.dive; d.t += 0.03 * n; this.cam.position.lerp(d.to, 1 - 0.88 ** n); this.ctl.target.lerp(d.to, 1 - 0.8 ** n); this.dirty = true; if (d.t >= 1) { this.dive = null; d.done(); return } }
      this.ctl.update(); if (this.dirty) { this.dirty = false; this.r.render(this.scene, this.cam) }
    }
    loop()
  }
  private clear(g: THREE.Group) { for (const m of g.children as THREE.Mesh[]) m.geometry.dispose(); g.clear() }
  private mesh(k: Kit, m: Parameters<typeof shape>[1], points: Float32Array) {
    const g = new THREE.BufferGeometry(), { faces, facing, worn, spots } = shape(k, m), way = new THREE.InterleavedBuffer(facing, 4); g.setAttribute('position', new THREE.BufferAttribute(points, 3)); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(way, 3, 0, true)); g.setAttribute('facing', new THREE.InterleavedBufferAttribute(way, 4, 0, true))
    if (worn) g.setAttribute('worn', new THREE.BufferAttribute(worn, 1, true)); if (spots) g.setAttribute('uv', new THREE.BufferAttribute(spots, 2, true)); g.setIndex(new THREE.BufferAttribute(faces, 1)); return g
  }
  /** Stretches the person and every part to someone's measurements. False if a newer size took over. */
  async fit(kit: Kit, body: Body): Promise<boolean> {
    const turn = ++this.turn, first = !this.parts.children.length, H = body.height * 10, resized = H !== this.tall; this.tall = H; if (first || resized) this.home()
    const bends = tailor(kit, body), heart = bends.torso(kit.light, Math.hypot(kit.light[0], kit.light[2] - kit.limbs.torso.o[2]) - 14), fresh: THREE.Mesh[] = [], people: THREE.Mesh[] = []; let since = performance.now(), sole = 0
    const rest = async () => { if (performance.now() - since < 30) return true; await new Promise(r => setTimeout(r)); since = performance.now(); return turn === this.turn }, drop = () => { for (const m of [...fresh, ...people]) m.geometry.dispose(); return false }
    for (const f of kit.person) { if (!await rest()) return drop(); const m = new THREE.Mesh(this.mesh(kit, f, grown(kit, f, bends)), this.flesh[f.kind]); m.castShadow = m.receiveShadow = f.kind !== 'cut' && f.kind !== 'eye'; m.userData.head = f.kind !== 'cloth' && f.kind !== 'glove'; people.push(m) }
    for (const p of kit.parts) {
      if (!await rest()) return drop()
      const at = fitted(kit, p, bends), g = this.mesh(kit, p, at), wait = new Float32Array(p.n); for (let i = 0; i < p.n; i++) { wait[i] = Math.hypot(at[i * 3] - heart[0], at[i * 3 + 1] - heart[1], at[i * 3 + 2] - heart[2]) / (H * 0.8); sole = Math.min(sole, at[i * 3 + 1]) }
      g.setAttribute('wait', new THREE.BufferAttribute(wait, 1)); g.computeBoundingBox(); const mid = g.boundingBox!.getCenter(new THREE.Vector3()), joint = bends.at(p.limb), leg = p.pair && mid.y < H * 0.5
      // Both sides share one mesh. The right one is flipped.
      for (const side of p.pair ? [1, -1] : [1]) {
        const mesh = new THREE.Mesh(g, this.mats[p.role]), x = p.pair ? joint[0] : 0, away = new THREE.Vector3(mid.x - x, 0, mid.z - joint[2] * 0.4).normalize().multiplyScalar(150); away.x += p.pair ? leg ? 90 : 130 : 0; away.x *= side; away.y = (mid.y - H * 0.6) * 0.16
        mesh.scale.x = side; mesh.castShadow = mesh.receiveShadow = true; mesh.userData = { piece: p.piece, role: p.role, home: mesh.position.clone(), away, slide: 0 }; fresh.push(mesh)
        if (p.role === 'light' && p.piece !== 'helmet') { const s = new THREE.Sprite(this.halo), b = g.boundingBox!, wide = p.piece === 'chest' ? 150 : 46; s.scale.set(wide, wide, 1); s.position.set(mid.x + (p.piece === 'hand' ? -8 : 0), mid.y, p.piece === 'hand' ? mid.z : b.max.z + 6); mesh.add(s) }
      }
    }
    this.clear(this.parts); this.clear(this.figure); this.parts.add(...fresh); this.figure.add(...people); this.sole = sole; if (this.look) this.show(this.look); this.dirty = true; return true
  }
  /** The helmet fits closer than hair does, so the head hides while it's on. */
  private bare() { const hidden = this.look?.on.includes('helmet') && this.look.apart < 0.05 && this.grow.value > 0.85; for (const m of this.figure.children) if (m.userData.head) m.visible = !hidden; this.r.shadowMap.needsUpdate = true }
  show(l: Look) {
    this.look = l; for (const set of [this.mats, this.lit]) { set.main.color.set(l.colours.main); set.trim.color.set(l.colours.trim); set.light.emissive.set(l.colours.light) }
    (this.flesh.glove as THREE.MeshPhysicalMaterial).color.set(l.colours.main); this.halo.color.set(l.colours.light)
    for (const m of this.parts.children as THREE.Mesh[]) { const d = m.userData; const on = l.on.includes(d.piece); if (on && !m.visible && !this.still && d.shown !== undefined) d.slide = 1; d.shown = m.visible = on; m.material = (d.piece === l.chosen ? this.lit : this.mats)[d.role as Metal]; this.put(m) }
    this.bare(); this.floor.position.y = l.on.includes('boot') ? this.sole : 0; this.scene.environmentIntensity = l.dark ? 0.8 : 1; this.dirty = true
  }
  private put(m: THREE.Object3D) { m.position.copy(m.userData.home).addScaledVector(m.userData.away, this.look.apart + m.userData.slide * 1.6); this.dirty = this.r.shadowMap.needsUpdate = true }
  /** Grows the armour over the body, starting at the chest light. */
  suitUp() { if (this.still) return; this.grow.value = 0; this.born = performance.now(); this.dirty = true }
  home() { const h = this.tall * 1.12, half = this.cam.fov * Math.PI / 360, d = Math.max(h / 2 / Math.tan(half), this.tall * 0.36 / Math.tan(half) / this.cam.aspect); this.ctl.target.set(0, this.tall * 0.5, 0); this.cam.position.set(d * 0.42, this.tall * 0.46, d * 0.95); this.dirty = true }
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
