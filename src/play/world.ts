import { make, type V3 } from '../core/structure'
import { METALS, type Force, type Model } from '../sim/models'
import { ACC, KB, Sim } from '../sim/sim'
import { screened } from '../sim/screened'
import { alloy, GRIP, STIFF, type Pull } from './alloy'
import { CARBON_NAMES, piece, type Piece } from './carbon'
import { letters, stamp, STAMPS } from './ink'
import { layOut, pair, tidyProgram, type Rule, type Slot } from './program'

export type Texture = 'flat' | 'bumps' | 'grooves' | 'rough'
export type Order = 'follow' | 'draw' | 'cover' | 'remove' | 'program' | 'patch'
export const METAL_NAMES: Record<string, string> = { Ag: 'Silver', Au: 'Gold', Cu: 'Copper', Ni: 'Nickel', Pt: 'Platinum' }
export type Pen = 1 | 2 | 3 | keyof typeof STAMPS
export const MOST = 2600, DT = 4
/** The longest a carbon bond gets before it counts as snapped, Å, and how hard each atom can be pulled, eV/Å. Carbon holds on far tighter than metal. */
export const SNAP = 2.05, HAUL = 24
/** How far a carried atom hangs below the middle of its bot, and how high the bot's middle is when it stands, Å. */
export const GRASP = 3.6, STAND = 2.7
/** Half the gap between neighbours in the pure metal, so touching atoms look like they touch. */
export const size = (el: string) => el === 'C' ? 0.73 : METALS[el][1] / Math.SQRT2 / 2
export const TRIES = 8
const LIP = 0.5, BIN = 3.9, SIDE = 40, FALL = 0.014 // How fast loose atoms come back down, Å/fs.
export interface Bot { p: V3; v: V3; walk: boolean; cargo: string | null; job: Job | null; phase: 'free' | 'fetch' | 'bring' | 'put' | 'reach' | 'lift' | 'return'; grip: number | null; since: number; /** Which way it stands from what it's working on. */ out: V3; /** How high it was when it started lifting. What comes up in a long string isn't coming off. */ from?: number }
interface Job { site: number; take: boolean; el: string; /** Which atom to take, if only that one will do, and how often it has slipped away. */ atom?: number; slips?: number; /** Where an order wants it put. Without one, a taken atom goes to the tray. */ slot?: Slot; /** Where a carbon atom is or should go, and which way is outwards there. */ spot?: V3; out?: V3 }
interface Kept { id: number; el: string; coat: boolean; held: boolean; p: V3; v: V3 }

/** The patch of metal you play with. Real forces on every atom; the bots are pretend and only push and pull on them. Knows nothing about the screen. */
export class World {
  sim!: Sim; id: number[] = []; el: string[] = []; coat: boolean[] = []; readonly d: number; readonly half: [number, number]; readonly dock: V3; /** The height of the stage it all stands on. */ readonly floor: number
  /** Places an atom can sit, column by column, `wide` columns of `deep`. */ readonly sites: [number, number][] = []; readonly wide: number; readonly deep: number
  /** The perfect version of a carbon piece. Its atoms start as numbers 0, 1, 2 and so on, in the same order. */ readonly piece: Piece | null = null; /** How many bonds have snapped. */ broken = 0; private home = new Map<number, number>(); private before = new Map<number, V3>(); private fingers = new Set<number>()
  kelvin = 50; pulls: Pull[] = []; bots: Bot[] = []; order: Order = 'follow'; target: [number, number] = [0, 0]; jobs: Job[] = []; all = false; /** Wait by the tray when there's no work, so they don't block the view. */ rest = false; covered = 0; full = false
  pen: Pen = 1; /** What has been drawn, so it can be undone. */ strokes: number[][] = []; private trail: [number, number][] = []
  /** The bots' orders, first one first, and which one a tap moves. */ rules: Rule[] = []; chosen = 0; slots = new Map<string, Slot>(); /** Atoms nothing is resting on, that no build is using. */ private spare: number[] = []; /** How many places are filled, how many there are, and whether the bots have run out of atoms to do it with. */ built = { done: 0, all: 0, short: false }; private surveyed = -1; private idle = false
  private at = new Map<number, number>(); private next = 0; private rain: { el: string; p: V3; v: V3; site?: number }[] = []; private drop = new Set<number>(); private tries = new Map<number, number>(); private last = -1; private clock = 0; private checked = -1; private turn = 0
  private bins: number[][] = []; /** Every atom: 0 joined to the surface, 1 loose in the air, 2 carried by a finger or a bot. */ loose = new Uint8Array(0); private falling: number[] = []

  constructor(readonly surface: string, public paint: string, texture: Texture, private random: () => number = Math.random) {
    if (surface in CARBON_NAMES) {
      const c = this.piece = piece(surface); this.d = 2.53; this.half = c.half; this.floor = c.floor; this.dock = [0, c.half[1] + 15, c.floor + 1.3]; this.wide = this.deep = 0; this.sites = c.sites.map(s => [s.p[0], s.p[1]]); this.order = 'patch'
      this.build(c.sites.map(s => { const id = this.next++; this.home.set(id, id); return { id, el: 'C', coat: false, held: s.held, p: [...s.p] as V3, v: [0, 0, 0] as V3 } })); this.count(); return
    }
    const a = METALS[surface][1], d = this.d = a / Math.SQRT2, flat = texture === 'flat', [lx, ly] = flat ? [40, 23] : [17, 20], low = flat ? -1 : -2, nx = 2 * Math.round(lx / d) + 1, ny = 2 * Math.round(ly / d) + 1, list: Kept[] = []; this.half = [(nx - 1) / 2 * d, (ny - 1) / 2 * d]; this.floor = low * a / 2 - d / 2; this.dock = [0, this.half[1] + 13, this.floor + 1.3]; this.wide = nx - 3; this.deep = ny - 3
    const at = (l: number, i: number, j: number): V3 => { const o = l & 1 ? d / 2 : 0; return [i * d - this.half[0] + o, j * d - this.half[1] + o, l * a / 2] }
    for (let l = low; l <= 3; l++) for (let i = 0; i < nx - (l & 1); i++) for (let j = 0; j < ny - (l & 1); j++) {
      const x = i - (nx >> 1) + (l & 1 ? 0.5 : 0), y = j - (ny >> 1) + (l & 1 ? 0.5 : 0), rim = i === 0 || j === 0 || i === nx - 1 - (l & 1) || j === ny - 1 - (l & 1)
      if (l > 0) {
        if (rim || texture === 'flat') continue
        const near = (v: number) => Math.abs(((v % 6) + 9) % 6 - 3), wide = [0, 1.6, 1.1, 0.6][l]
        if (texture === 'bumps' && (near(x) > wide || near(y) > wide)) continue
        if (texture === 'grooves' && near(x) > wide) continue
        if (texture === 'rough' && (l > 1 || random() > 0.4)) continue
      }
      list.push({ id: this.next++, el: surface, coat: false, held: l === low || (rim && l <= 0), p: at(l, i, j), v: [0, 0, 0] })
    }
    for (let i = 1; i < nx - 2; i++) for (let j = 1; j < ny - 2; j++) { const p = at(1, i, j); this.sites.push([p[0], p[1]]) }
    this.build(list); this.count()
  }

  private build(list: Kept[]) {
    this.id = list.map(a => a.id); this.el = list.map(a => a.el); this.coat = list.map(a => a.coat); this.at = new Map(this.id.map((q, i) => [q, i])); this.pulls = this.pulls.filter(p => this.at.has(p.id))
    const held = Uint8Array.from(list, a => a.held ? 1 : 0), metal = this.piece ? screened(list.length) : alloy(this.el, held)
    const force: Force = { ...metal, run: (x, c, p, f, w) => { const e = metal.run(x, c, p, f, w); this.hold(x, f); return e } }
    const model: Model = { name: this.piece ? 'Tersoff with screening' : 'Sutton-Chen', paper: '', doi: '', good: '', bad: '', forces: [force], dt: DT, group: new Int32Array(list.length), groups: 1, tear: null }
    const old = this.sim; this.sim = new Sim(make(list.map(a => [a.el, a.p])), model, this.random); this.sim.held.set(held); this.sim.time = old?.time ?? 0; list.forEach((a, i) => this.sim.v.set(a.v, 3 * i)); this.map(); this.root()
  }
  private list(): Kept[] { const { x, v, held } = this.sim; return this.id.map((id, i) => ({ id, el: this.el[i], coat: this.coat[i], held: !!held[i], p: [x[3 * i], x[3 * i + 1], x[3 * i + 2]], v: [v[3 * i], v[3 * i + 1], v[3 * i + 2]] })) }
  /** Springs from fingers and bots, with a limit on how hard they pull and enough drag that atoms don't swing about. */
  private hold(x: Float64Array, f: Float64Array) {
    for (const p of this.pulls) {
      const i = this.at.get(p.id); if (i === undefined || !this.sim) continue
      const { v, m } = this.sim, drag = 2 * Math.sqrt(STIFF * m[i] / ACC), F = [0, 1, 2].map(k => STIFF * (p.to[k] - x[3 * i + k])), size = Math.hypot(F[0], F[1], F[2]), s = Math.min(1, (this.piece ? HAUL : GRIP) / (size || 1))
      p.now = size * s; for (let k = 0; k < 3; k++) f[3 * i + k] += s * F[k] - drag * v[3 * i + k]
    }
    // Nothing hangs in the air: whatever has come off is brought back down, clumps and all.
    if (this.sim) for (const i of this.falling) { const { v, m } = this.sim, q = m[i] / ACC / 300; for (let k = 0; k < 3; k++) f[3 * i + k] += q * ((k === 2 ? -FALL : 0) - v[3 * i + k]) }
  }
  index(id: number) { return this.at.get(id) ?? -1 }
  spot(i: number): V3 { const { x } = this.sim; return [x[3 * i], x[3 * i + 1], x[3 * i + 2]] }

  /** Sorts the atoms into columns, so finding the ones near a point is quick. */
  private map() { const { x } = this.sim, B: number[][] = this.bins = Array.from({ length: SIDE * SIDE }, () => []); for (let i = 0; i < this.id.length; i++) B[bin(x[3 * i]) + SIDE * bin(x[3 * i + 1])].push(i) }
  private near(x: number, y: number, r: number, f: (i: number, rr: number) => void) {
    const q = this.sim.x; for (let b = bin(y - r); b <= bin(y + r); b++) for (let a = bin(x - r); a <= bin(x + r); a++) for (const i of this.bins[a + SIDE * b]) { const rr = (q[3 * i] - x) ** 2 + (q[3 * i + 1] - y) ** 2; if (rr < r * r) f(i, rr) }
  }
  /** Works out what is still joined to the surface, by following atoms that touch. */
  private root() {
    const n = this.id.length, { x, held } = this.sim, L = this.loose = new Uint8Array(n).fill(1), todo: number[] = [], s = this.el.map(size)
    const spread = (as: number) => { while (todo.length) { const i = todo.pop()!; this.near(x[3 * i], x[3 * i + 1], BIN, (j, rr) => { if (L[j] === 1 && rr + (x[3 * i + 2] - x[3 * j + 2]) ** 2 < (this.piece ? SNAP : 1.3 * (s[i] + s[j])) ** 2) { L[j] = as; todo.push(j) } }) } }
    for (let i = 0; i < n; i++) if (held[i]) { L[i] = 0; todo.push(i) } spread(0)
    for (const p of this.pulls) { const i = this.index(p.id); if (i >= 0 && L[i] === 1) { L[i] = 2; todo.push(i) } } spread(2)
    this.falling = []; for (let i = 0; i < n; i++) if (L[i] === 1) this.falling.push(i)
  }
  /** The highest atom near a point: its place in the lists, or -1. */
  top(x: number, y: number, wide = 0.73 * this.d, free = false) { const q = this.sim.x; let at = -1, z = -1e9; this.near(x, y, wide, i => { if (q[3 * i + 2] > z && !this.loose[i] && !(free && this.sim.held[i])) { z = q[3 * i + 2]; at = i } }); return at }
  height(x: number, y: number) { const i = this.top(x, y); return i >= 0 ? this.sim.x[3 * i + 2] : this.piece ? this.floor - LIP : 0 }
  /** How high the middle of a ball this big sits when it rests on whatever is below. */
  seat(x: number, y: number, r: number, skip?: ReadonlyMap<number, V3>) { const q = this.sim.x; let z = this.floor + r; this.near(x, y, BIN, (i, rr) => { const R = r + size(this.el[i]); if (rr < R * R && !this.loose[i] && !skip?.has(this.id[i])) z = Math.max(z, q[3 * i + 2] + Math.sqrt(R * R - rr)) }); return z }
  /** The height of whatever a bot would stand on here: the metal, or the stage round it. */
  ground(x: number, y: number) { return Math.abs(x) < this.half[0] + this.d / 2 && Math.abs(y) < this.half[1] + this.d / 2 ? this.height(x, y) + (this.piece ? LIP : this.d / 2) : this.floor }
  inside(x: number, y: number) { return Math.abs(x) < this.half[0] - this.d * 0.6 && Math.abs(y) < this.half[1] - this.d * 0.6 }
  private count() {
    if (this.piece) { // Counts the bonds a perfect piece would have that aren't there.
      const { sites } = this.piece, at = new Int32Array(sites.length).fill(-1); this.id.forEach((id, i) => { const s = this.home.get(id); if (s !== undefined) at[s] = i }); let all = 0; this.broken = 0
      sites.forEach((s, a) => { for (const b of s.next) if (b > a && !(s.held && sites[b].held)) { all++; if (at[a] < 0 || at[b] < 0 || this.apart(at[a], this.spot(at[b])) > SNAP) this.broken++ } }); this.covered = 1 - this.broken / all; return
    }
    let n = 0; for (const [x, y] of this.sites) { const i = this.top(x, y); if (i >= 0 && this.coat[i]) n++ } this.covered = n / this.sites.length
  }
  private apart(i: number, p: V3) { const { x } = this.sim; return Math.hypot(x[3 * i] - p[0], x[3 * i + 1] - p[1], x[3 * i + 2] - p[2]) }

  /** Drops one atom of the coating towards a point. */
  add(x: number, y: number, z?: number, speed = 0.008, el = this.paint) {
    if (this.id.length + this.rain.length >= MOST) { this.full = true; return false }
    if (!this.inside(x, y)) return false
    const p: V3 = [x, y, z ?? this.height(x, y) + 9]; if (this.rain.some(r => Math.hypot(r.p[0] - x, r.p[1] - y, r.p[2] - p[2]) < 2.6)) return false
    for (let i = 0, q = this.sim.x; i < this.id.length; i++) if (Math.hypot(q[3 * i] - x, q[3 * i + 1] - y, q[3 * i + 2] - p[2]) < 0.75 * this.d) return false
    this.rain.push({ el, p, v: [0, 0, -speed] }); return true
  }
  spray(x: number, y: number) { const r = 4.5 * Math.sqrt(this.random()), t = 2 * Math.PI * this.random(); return this.add(x + r * Math.cos(t), y + r * Math.sin(t)) }
  /** Moves held atoms from where they started. Sliding rolls them over whatever is in the way, and brings buried ones up on top so they can go anywhere. */
  haul(from: ReadonlyMap<number, V3>, by: V3, lift: boolean) {
    let up = by[2]; if (!lift && !this.piece) { up = -1e9; for (const [id, p] of from) { const i = this.index(id); if (i >= 0) up = Math.max(up, this.seat(p[0] + by[0], p[1] + by[1], size(this.el[i]), from) - p[2]) } up *= Math.min(1, Math.hypot(by[0], by[1])) }
    for (const q of this.pulls) { const p = from.get(q.id); if (p) q.to = [p[0] + by[0], p[1] + by[1], Math.max(p[2] + up, this.floor + 2)] }
  }
  grab(ids: number[]) { const from = new Map(ids.map(id => [id, this.spot(this.index(id))])); this.pulls = this.pulls.filter(p => !from.has(p.id)); for (const [id, p] of from) { this.pulls.push({ id, to: [...p] }); this.fingers.add(id) } return from }
  /** What comes along when you grab a clump: everything close by, or a whole ring of a tube. */
  clump(i: number) {
    const c = this.spot(i), sites = this.piece?.round && this.piece.sites, along = sites && sites[this.home.get(this.id[i]) ?? -1]?.p[0]
    return this.id.flatMap((id, k) => !this.sim.held[k] && (along === undefined || !sites ? this.apart(k, c) < (this.piece ? 3 : 1.45 * this.d) : Math.abs((sites[this.home.get(id) ?? -1]?.p[0] ?? 1e9) - along) < 1.9) ? [id] : [])
  }
  release(ids: Iterable<number>) { const go = new Set(ids); this.pulls = this.pulls.filter(p => !go.has(p.id)); for (const id of go) this.fingers.delete(id); this.root() }

  // ---- The bots --------------------------------------------------------------
  /** Where each bot stands when there's nothing to do: rows either side of the tray, then behind it. */
  private park(k: number): [number, number] { const y = this.half[1]; return k < 20 ? [[-13, 13, -18.8, 18.8][k % 4], y + 7 + 5.6 * (k >> 2)] : k < 23 ? [6.5 * (k - 21), y + 26.5] : [6.2 * (k - 26), y + 35] }
  crew(n: number) {
    while (this.bots.length < n) { const [x, y] = this.park(this.bots.length); this.bots.push({ p: [x, y, this.floor + STAND], v: [0, 0, 0], walk: true, cargo: null, job: null, phase: 'free', grip: null, since: 0, out: [0, 0, 1] }) }
    for (const b of this.bots.splice(n)) this.quit(b)
  }
  private quit(b: Bot, again = false) { if (b.grip !== null) this.release([b.grip]); const j = b.job; if (again && this.order !== 'program' && j?.atom !== undefined && this.index(j.atom) >= 0 && (j.slips = (j.slips ?? 0) + 1) < 6) this.jobs.push(j); b.grip = b.job = null; b.phase = b.cargo ? 'return' : 'free'; b.since = 0 }
  command(o: Order) { if (o === this.order) return; this.order = o; this.all = false; this.jobs = []; for (const b of this.bots) this.quit(b); this.surveyed = -1; this.pulls = this.pulls.filter(p => !p.pin) }
  coverAll() { this.command('cover'); this.all = true; this.tries.clear(); this.checked = -1 }
  /** Points the bots somewhere. Depending on the order, they gather there, or get work to do there. */
  point(x: number, y: number, begin = false) {
    this.target = [x, y]; if (this.order === 'follow' || this.order === 'patch') return; if (this.order === 'program') { const q = this.rules[this.chosen]; if (q && q.make !== 'tray' && String(this.cell(q.x, q.y)) !== String(this.cell(x, y))) this.run(this.rules.map(o => o === q ? { ...q, x, y } : o)); return } if (this.order === 'draw') return this.draw(x, y, begin)
    if (this.piece) { for (const r of [0, 1.2]) for (let k = 0; k < (r ? 6 : 1); k++) { const i = this.top(x + r * Math.cos(k * Math.PI / 3), y + r * Math.sin(k * Math.PI / 3), 0.8, true); if (i >= 0) this.snip(i) } return }
    if (begin) this.last = -1
    if (this.order === 'cover') return this.sites.forEach(([a, b], s) => { if (Math.hypot(a - x, b - y) < 6 && !this.coat[this.top(a, b)]) this.ask(s) })
    const [i, j] = this.cell(x, y), near = this.site(i, j); if (near === null || near === this.last) return
    this.last = near; this.sites.forEach(([a, b], s) => { if (Math.hypot(a - x, b - y) < 1.1 * this.d) this.ask(s, true) })
  }
  private cell(x: number, y: number): [number, number] { return [Math.round((x + this.half[0]) / this.d - 0.5) - 1, Math.round((y + this.half[1]) / this.d - 0.5) - 1] }
  private site(i: number, j: number) { return i < 0 || j < 0 || i >= this.wide || j >= this.deep ? null : i * this.deep + j }
  /** Asks for a carbon atom to be cut out. */
  private snip(i: number) { const site = this.home.get(this.id[i]) ?? this.piece!.sites.reduce((a, s, k) => this.apart(i, s.p) < this.apart(i, this.piece!.sites[a].p) ? k : a, 0), n = this.jobs.length; this.ask(site, true, this.id[i]); if (this.jobs.length > n) this.jobs[n].out = this.piece!.sites[site].out }
  private ask(site: number, take = false, atom?: number) { if (!this.jobs.some(j => j.site === site) && !this.bots.some(b => b.job?.site === site)) this.jobs.push({ site, take, el: this.paint, atom }) }

  /** The next job that isn't right beside a bot already at work. Bots that crowd each other get stuck. */
  private pick() {
    const on = this.bots.flatMap(b => b.job ? [this.sites[b.job.site]] : []), n = this.jobs.findIndex(j => { const [x, y] = this.sites[j.site]; return on.every(([a, b]) => Math.hypot(a - x, b - y) > 5.6) })
    return n < 0 && !this.jobs[0].take ? 0 : n // New atoms get fetched first, so by the time they arrive there's usually room.
  }

  // ---- Mending carbon ---------------------------------------------------------
  /** Follows the pattern out from the edge that's held, finding which atoms are where they belong, which are strays, and which places are empty. Then hands out the work. */
  private mend() {
    this.surveyed = this.clock; const { sites } = this.piece!, { x, held } = this.sim, n = this.id.length, now = new Map(this.id.map((id, i) => [id, this.spot(i)])); let moved = 0, free = 0
    for (let i = 0; i < n; i++) if (!held[i] && !this.loose[i]) { const p = this.before.get(this.id[i]); free++; if (p) moved += this.apart(i, p) } this.before = now
    this.jobs = []; if (this.fingers.size || moved / (free || 1) > 0.25) return // Let it stop swinging first, or a bend looks like damage.
    const who = new Int32Array(sites.length).fill(-1), used = new Uint8Array(n), todo: number[] = [], bad = new Set<number>()
    /** Where a place is now, going by the neighbours that are still right. */
    const where = (t: number) => { const sum: V3 = [0, 0, 0]; let c = 0; for (const s of sites[t].next) if (who[s] >= 0) { c++; for (let k = 0; k < 3; k++) sum[k] += x[3 * who[s] + k] + sites[t].p[k] - sites[s].p[k] } return { p: sum.map(v => v / c) as V3, c } }
    const closest = (p: V3, r: number, any = false) => { let at = -1; this.near(p[0], p[1], r, i => { if (!(used[i] && !any) && this.loose[i] !== 1) { const q = this.apart(i, p); if (q < r) { r = q; at = i } } }); return at }
    for (let i = 0; i < n; i++) if (held[i]) { who[this.home.get(this.id[i])!] = i; used[i] = 1; todo.push(this.home.get(this.id[i])!) }
    for (let q = 0; q < todo.length; q++) for (const t of sites[todo[q]].next) if (who[t] < 0) { const i = closest(where(t).p, 0.75); if (i >= 0) { who[t] = i; used[i] = 1; todo.push(t) } }
    // Both sides of a rip can look right on their own. If they don't meet, the side that's moved most is wrong.
    sites.forEach((s, a) => { for (const b of s.next) if (b > a && who[a] >= 0 && who[b] >= 0 && this.apart(who[a], this.spot(who[b])) > SNAP) bad.add(this.apart(who[a], s.p) > this.apart(who[b], sites[b].p) && !s.held ? a : b) })
    for (const s of bad) if (!sites[s].held) { used[who[s]] = 0; who[s] = -1 }
    who.forEach((i, s) => { if (i >= 0) this.home.set(this.id[i], s) })
    this.pulls = this.pulls.filter(p => { if (!p.pin) return true; const i = this.index(p.id), s = this.home.get(p.id)!; if (i < 0 || who[s] !== i) return false; if (sites[s].next.every(t => who[t] >= 0 && this.apart(i, this.spot(who[t])) < 1.75)) return false; const w = where(s); if (w.c) p.to = w.p; return true })
    const holes = sites.flatMap((s, t) => { if (who[t] >= 0) return []; const { p, c } = where(t); return c && closest(p, 1.15, true) < 0 ? [{ t, p, c, out: s.out }] : [] }).sort((a, b) => b.c - a.c)
    const fill = (h: typeof holes[0]) => { const m = this.jobs.length; this.ask(h.t); if (this.jobs.length > m) Object.assign(this.jobs[m], { el: 'C', spot: h.p, out: h.out }) }
    for (const h of holes) if (h.c > 1) fill(h)
    for (let i = 0; i < n; i++) if (!used[i] && this.loose[i] !== 1) this.snip(i)
    for (const h of holes) if (h.c === 1) fill(h)
  }
  /** Takes a bot round a tube, not through it. */
  private skirt(b: Bot, goal: V3): V3 {
    const { round } = this.piece!; if (!round) return goal
    const y = b.p[1], z = b.p[2] - round.z, r = Math.hypot(y, z), a = Math.atan2(z, y), want = Math.atan2(goal[2] - round.z, goal[1]), d = Math.atan2(Math.sin(want - a), Math.cos(want - a)), wide = round.r + GRASP + 3
    if (Math.abs(d) < 0.5 || r > wide + 5 || Math.abs(b.p[0]) > this.half[0] + 6) return goal
    const to = a + Math.sign(d) * 0.6; return [goal[0], wide * Math.cos(to), round.z + wide * Math.sin(to)]
  }

  // ---- Orders ----------------------------------------------------------------
  /** Gives the bots a list of orders. They keep at it, so anything knocked over gets put back. */
  run(rules: unknown, chosen = this.chosen) {
    if (this.piece) { this.rules = tidyProgram(rules); return } // Kept for when it's metal again.
    this.rules = tidyProgram(rules); this.chosen = Math.max(0, Math.min(this.rules.length - 1, chosen)); const next = layOut(this.rules, this), q = this.rules[this.chosen]; if (q) this.target = [q.x, q.y]
    for (const b of this.bots) if (b.job?.slot) { const key = [...this.slots].find(e => e[1] === b.job!.slot)?.[0], s = key && next.get(key); if (s && s.el === b.job.slot.el) b.job.slot = s; else this.quit(b) }
    this.slots = next; this.surveyed = -1
  }
  /** Looks at what is where: which places are filled, and which atoms are free to take. */
  private survey() {
    const { x, held } = this.sim, layer = this.d / Math.SQRT2, used = new Set<number>(); this.built = { done: 0, all: 0, short: false }; this.idle = false; this.surveyed = this.clock
    for (const s of this.slots.values()) {
      let at = -1, best = Infinity; this.near(s.p[0], s.p[1], 0.55 * this.d, (i, rr) => { const h = x[3 * i + 2] - s.p[2]; if (!this.loose[i] && Math.abs(h) < 0.6 * layer && rr + h * h < best) { best = rr + h * h; at = i } })
      s.state = at < 0 ? this.seat(s.p[0], s.p[1], size(s.el ?? this.surface)) > s.p[2] + 1.2 * layer ? 'wrong' : 'open' : (s.el && this.el[at] !== s.el) || s.on.some(o => o.state !== 'done') ? 'wrong' : 'done'; if (s.state === 'done') { used.add(at); s.tries = 0; this.built.done++ } if (s.tries < TRIES) this.built.all++
    }
    this.spare = []; for (let i = 0; i < this.id.length; i++) if (!held[i] && !this.loose[i] && x[3 * i + 2] > layer / 2 && !used.has(i)) if (this.above(i) === i) this.spare.push(this.id[i])
  }
  /** Climbs from an atom to whatever is resting on it, right up to the top. */
  private above(i: number) { const { x } = this.sim; for (let k = 0; k < 9 && i >= 0; k++) { let up = -1, z = x[3 * i + 2] + 0.28 * this.d; this.near(x[3 * i], x[3 * i + 1], 0.85 * this.d, j => { if (x[3 * j + 2] > z && !this.loose[j]) { up = j; z = x[3 * j + 2] } }); if (up < 0) break; i = up } return i }
  /** The next thing for a bot to do, going down the list of orders. Bots keep clear of each other, or they get stuck. */
  private obey(b: Bot): Job | null {
    const busy = this.bots.filter(o => o !== b && o.job), on = busy.flatMap(o => [...(o.job!.slot ? [o.job!.slot.p] : []), ...(o.job!.take && o.phase !== 'bring' ? [this.spot(this.index(o.job!.atom!))] : [])]), clear = (p: V3) => on.every(q => !(Math.hypot(q[0] - p[0], q[1] - p[1]) < 5.6))
    const taken = new Set([...busy.map(o => o.job!.atom), ...this.pulls.map(p => p.id)]), spare = this.spare.flatMap(id => { const i = this.index(id); return i >= 0 && !taken.has(id) && clear(this.spot(i)) ? [i] : [] }), slots = [...this.slots.values()]
    const free = (r: number) => slots.find(s => s.rule === r && s.state === 'open' && s.tries < TRIES && s.on.every(o => o.state === 'done') && !busy.some(o => o.job!.slot === s) && clear(s.p))
    const take = (i: number, slot?: Slot): Job => { if (slot) slot.tries++; this.spare = this.spare.filter(q => q !== this.id[i]); return { site: -1, take: true, el: this.el[i], atom: this.id[i], slot } }
    const open = (r: number) => slots.some(s => s.rule === r && s.state === 'open' && s.tries < TRIES && s.on.every(o => o.state === 'done')), wants = (i: number, k: number) => { const q = this.rules[k]; return q.from === 'top' && q.make !== 'tray' && (q.el === 'any' || q.el === this.el[i]) }
    const from = (i: number) => { const r = this.rules.findIndex((_, k) => wants(i, k) && free(k)); return r < 0 && this.rules.some((_, k) => wants(i, k) && open(k)) ? null : take(i, r < 0 ? undefined : free(r)) }
    for (let r = 0; r < this.rules.length; r++) {
      const q = this.rules[r], fits = spare.filter(i => q.el === 'any' || this.el[i] === q.el); if (q.make === 'tray') { if (fits.length) return take(fits[0]); continue }
      // Something is in the way: clear it, from the top down.
      for (const s of slots) if (s.rule === r && s.state === 'wrong' && s.tries < TRIES) { const i = this.above(this.top(s.p[0], s.p[1], 0.85 * this.d, true)), job = spare.includes(i) && from(i); if (job) { s.tries += 0.2; return job } }
      const s = free(r); if (!s) continue; if (q.from === 'tray') { s.tries++; return { site: -1, take: false, el: q.el, slot: s } }
      if (fits.length) { const far = (i: number) => { const p = this.spot(i); return Math.hypot(p[0] - s.p[0], p[1] - s.p[1]) }; return take(fits.reduce((a, c) => far(c) < far(a) ? c : a), s) }
      this.built.short = !this.spare.some(id => q.el === 'any' || this.el[this.index(id)] === q.el) && !busy.length
    }
    this.idle = true; return null
  }
  /** Sprinkles loose atoms of two metals about, for the bots to sort out. */
  scatter(n = 20) {
    const from = [...new Set(this.rules.filter(r => r.from === 'top' && r.el !== 'any' && r.el !== this.surface).map(r => r.el))], els = from.length > 1 ? from : pair(this.surface), at: number[][] = []; this.surveyed = -1
    for (let k = 0, tries = 0; k < n * els.length && tries < 4000; tries++) { const [x, y] = this.sites[Math.floor(this.random() * this.sites.length)]; if (at.every(p => Math.hypot(p[0] - x, p[1] - y) > 1.5 * this.d) && this.add(x, y, undefined, undefined, els[k % els.length])) { at.push([x, y]); k++ } }
  }

  // ---- Drawing ---------------------------------------------------------------
  /** Carries the line on to a new point, with no gaps, or puts a stamp there. */
  private draw(x: number, y: number, begin: boolean) {
    const to = this.cell(x, y); if (begin) { this.strokes.push([]); this.trail = [] } else if (typeof this.pen === 'string') return
    if (typeof this.pen === 'string') { for (const [i, j] of stamp(this.pen)) this.ink(to[0] + i, to[1] + j); return }
    const from = this.trail.at(-1) ?? to, n = Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]))
    for (let k = this.trail.length ? 1 : 0; k <= n; k++) {
      const c: [number, number] = [Math.round(from[0] + (to[0] - from[0]) * k / (n || 1)), Math.round(from[1] + (to[1] - from[1]) * k / (n || 1))]; this.trail.push(c)
      if (this.pen === 1) { // A shaky finger clips the corners of the grid. Taking those out keeps thin lines thin.
        const [a, b] = this.trail.slice(-3), stroke = this.strokes.at(-1), extra = b && this.site(...b); if (this.trail.length > 2 && Math.abs(a[0] - c[0]) === 1 && Math.abs(a[1] - c[1]) === 1 && (a[0] === b[0] || a[1] === b[1]) && stroke?.at(-1) === extra) { stroke!.pop(); this.trail.splice(-2, 1); this.unask(extra!) }
        this.ink(...c)
      } else for (let i = 0; i < this.pen; i++) for (let j = 0; j < this.pen; j++) this.ink(c[0] + i - (this.pen === 3 ? 1 : 0), c[1] + j - (this.pen === 3 ? 1 : 0))
    }
  }
  /** Asks for one dot of a drawing, unless that place is already coated. */
  private ink(i: number, j: number) { const s = this.site(i, j); if (s === null || this.coat[this.top(...this.sites[s])]) return; if (!this.strokes.length) this.strokes.push([]); const l = this.strokes.at(-1)!; if (!l.includes(s)) { l.push(s); this.ask(s) } }
  private unask(site: number) { this.jobs = this.jobs.filter(j => j.site !== site || j.take); for (const b of this.bots) if (b.job?.site === site && !b.job.take) this.quit(b) }
  /** Takes places back: cancels what isn't there yet, and sends bots to fetch what is. */
  private clear(sites: Iterable<number>) { for (const s of sites) { this.unask(s); const i = this.top(...this.sites[s]); if (this.coat[i]) this.ask(s, true, this.id[i]) } }
  undo() { let l: number[] | undefined; while ((l = this.strokes.pop()) && !l.length); if (l) this.clear(l) }
  wipe() { this.strokes = []; this.clear(this.sites.keys()) }
  /** Swaps the drawing for some writing. False if it doesn't fit. */
  write(text: string) {
    const dots = letters(text, this.wide, this.deep); if (!dots) return false
    this.command('draw'); const keep = new Set(dots.map(([i, j]) => i * this.deep + j)); this.clear([...this.sites.keys()].filter(s => !keep.has(s))); this.strokes = [[]]; for (const [i, j] of dots) this.ink(i, j); return true
  }
  /** Every coated place, and every place still to be done, by metal. */
  get drawing() {
    if (this.piece) return {}
    const out: Record<string, number[]> = {}, put = (el: string, s: number) => (out[el] ??= []).push(s), done = new Set<number>()
    this.sites.forEach(([x, y], s) => { const i = this.top(x, y); if (this.coat[i]) { put(this.el[i], s); done.add(s) } })
    const air = [...this.rain, ...this.falling.filter(i => this.coat[i]).map(i => ({ el: this.el[i], p: this.spot(i) }))].map(({ el, p }) => ({ el, site: this.site(...this.cell(p[0], p[1])), take: false })) // Let go of, but not landed yet.
    for (const { el, site, take } of [...air, ...this.jobs, ...this.bots.flatMap(b => b.job ?? [])]) if (!take && site !== null && !done.has(site)) { put(el, site); done.add(site) }
    return out
  }
  /** Has the bots build a drawing somebody sent. */
  lay(drawing: Record<string, number[]>) {
    const all = Object.entries(drawing).flatMap(([el, l]) => l.map(site => ({ site, take: false, el }))).filter(j => this.sites[j.site]); if (!all.length) return
    this.command('draw'); this.jobs.push(...new Map(all.map(j => [j.site, j])).values()); this.strokes = [all.map(j => j.site)]
  }
  get busy() { return this.jobs.length + this.bots.filter(b => b.job).length }

  /** Moves the bots on by `t` seconds of real time. */
  fly(t: number) {
    this.clock += t; this.map(); if (this.turn++ % 3 === 0) this.root()
    if (this.clock > this.checked + 0.5) {
      this.checked = this.clock; this.count()
      if (this.all && this.jobs.length < this.bots.length) {
        const left = this.sites.flatMap(([x, y], s) => (this.tries.get(s) ?? 0) < 8 && !this.coat[this.top(x, y)] ? [s] : []).sort((a, b) => this.sites[b][1] - this.sites[a][1])
        for (const s of left.slice(0, 40)) { this.tries.set(s, (this.tries.get(s) ?? 0) + 1); this.ask(s) }
        if (!left.length && !this.busy) this.all = false
      }
    }
    if (this.order === 'program' && (this.surveyed < 0 || this.clock > this.surveyed + 0.25)) this.survey()
    if (this.order === 'patch' && this.clock > this.surveyed + 0.25) this.mend()
    this.bots.forEach((b, k) => {
      b.since += t; let goal: V3, lift = false
      if (b.phase === 'free' && this.jobs.length) { const n = this.pick(); if (n >= 0) { b.job = this.jobs.splice(n, 1)[0]; b.phase = b.job.take ? 'reach' : 'fetch'; b.since = 0 } }
      if (b.phase === 'free' && this.order === 'program' && !this.idle && (b.job = this.obey(b))) { b.phase = b.job.take ? 'reach' : 'fetch'; b.since = 0 }
      const site = b.job && (b.job.slot?.p ?? this.sites[b.job.site]), go = (p: Bot['phase']) => { b.phase = p; b.since = 0 }, near = (g: V3, r: number) => Math.hypot(g[0] - b.p[0], g[1] - b.p[1], g[2] - b.p[2]) < r, here = this.ground(b.p[0], b.p[1]), walked = b.walk, off = (p: V3, by: number): V3 => p.map((v, q) => v + by * (b.job?.out?.[q] ?? (q === 2 ? 1 : 0))) as V3; b.walk = false
      if (b.phase === 'fetch' || b.phase === 'return') { goal = [this.dock[0] + 4 * Math.cos(k * 2.4), this.dock[1] + 4 * Math.sin(k * 2.4), this.dock[2] + 8]; if (near(goal, 3)) { if (b.phase === 'fetch') { b.cargo = b.job!.el; go(b.job!.spot ? 'put' : 'bring') } else { b.cargo = null; go('free') } } }
      else if (b.phase === 'bring') { // Carry it over, then let go just above the surface.
        const z = this.seat(site![0], site![1], size(b.cargo!)) + 0.4; goal = [site![0], site![1], z + GRASP]
        if (Math.hypot(goal[0] - b.p[0], goal[1] - b.p[1]) > 3) goal[2] += 4
        else if (near(goal, 0.7) || b.since > 5) { const ok = this.add(site![0], site![1], z, 0.002, b.cargo!); if (ok) b.cargo = null; if (ok || b.since > 5 || this.full) this.quit(b) }
      } else if (b.phase === 'put') { // Carbon has to go in exactly the right place, from whichever side is outside.
        const { spot, out, site: s } = b.job!; goal = off(spot!, GRASP); const side = Math.hypot(goal[0] - b.p[0], goal[1] - b.p[1], goal[2] - b.p[2]); if (side > 4) goal = off(spot!, GRASP + 3)
        if (side < 0.7) { let room = true; this.near(spot![0], spot![1], 1.1, i => { if (this.apart(i, spot!) < 1.1) room = false }); if (room) { this.rain.push({ el: 'C', p: off(spot!, 0.1), v: [0, 0, 0], site: s }); b.cargo = null } this.quit(b) } else if (b.since > 6 || !out) this.quit(b)
      } else if (b.phase === 'reach' && this.piece) { // Cuts it free.
        const i = this.index(b.job!.atom!); if (i < 0 || b.since > 6) { this.quit(b); goal = [...b.p] } else { goal = off(this.spot(i), GRASP); if (near(goal, 0.9)) { this.drop.add(this.id[i]); b.cargo = 'C'; b.job = null; go('return') } else if (!near(goal, 4)) goal = off(this.spot(i), GRASP + 3) }
      } else if (b.phase === 'reach') {
        const { atom } = b.job!, i = atom === undefined ? this.top(site![0], site![1], this.d, true) : this.index(atom); if (i < 0 || b.since > 5) { this.quit(b, true); goal = [...b.p] } else { const p = this.spot(i); goal = [p[0], p[1], p[2] + GRASP]; if (near(goal, 0.7) && !this.pulls.some(q => q.id === this.id[i])) { b.from = undefined; b.grip = this.id[i]; this.pulls.push({ id: b.grip, to: p }); go('lift') } }
      } else if (b.phase === 'lift') {
        lift = true; b.from ??= b.p[2]; const pull = this.pulls.find(p => p.id === b.grip), i = b.grip === null ? -1 : this.index(b.grip); if (!pull || i < 0 || b.since > 4 || (!this.loose[i] && b.p[2] > b.from + 9)) { this.quit(b, true); goal = [...b.p] } else {
          const p = this.spot(i), up = Math.min(pull.to[2] + 14 * t, p[2] + 1.5); pull.to[2] = up; goal = [pull.to[0], pull.to[1], p[2] + GRASP]
          if (this.loose[i] && p[2] > this.height(p[0], p[1]) + 4) { b.cargo = this.el[i]; this.drop.add(b.grip!); this.pulls = this.pulls.filter(q => q !== pull); b.grip = null; if (b.job!.slot) go('bring'); else { b.job = null; go('return') } }
        }
      } else { // Nothing to do: stand by the tray, or gather where the finger is. Short trips are walked, long ones are hopped.
        const line = !!this.piece?.round, ring = 5.2 * Math.sqrt(k), step = 5.6 * Math.ceil(k / 2) * (k & 1 ? 1 : -1), edge = (v: number, a: 0 | 1) => Math.max(3 - this.half[a], Math.min(this.half[a] - 3, v)), [x, y] = this.rest || this.order !== 'follow' ? this.park(k) : line ? Math.abs(this.target[0] + step) < this.half[0] - 3 ? [this.target[0] + step, 0] : this.park(k) : [edge(this.target[0] + ring * Math.cos(k * 2.4), 0), edge(this.target[1] + ring * Math.sin(k * 2.4), 1)]
        const there = this.ground(x, y), far = Math.hypot(x - b.p[0], y - b.p[1]); b.walk = Math.abs(there - here) < 3.5 && far < (walked ? 30 : 6); goal = [x, y, (b.walk ? here : Math.max(there, here) + Math.min(9, 0.5 * far)) + STAND]
      }
      if (this.piece && b.phase !== 'free') goal = this.skirt(b, goal)
      const lean = b.job?.out ?? [0, 0, 1], turn = 1 - Math.exp(-9 * t), o = b.out.map((v, q) => v + (lean[q] - v) * turn + (q === 1 ? 1e-3 : 0)), L = Math.hypot(...o); b.out = o.map(v => v / L) as V3
      const D = [0, 1, 2].map(q => goal[q] - b.p[q]), far = Math.hypot(D[0], D[1], D[2]), want = Math.min(lift ? 20 : b.walk ? 26 : 85, far * 7), push = D.map(q => far ? q / far * want : 0), ease = 1 - Math.exp(-t * 10)
      for (const o of this.bots) if (o !== b && !lift) { const x = b.p[0] - o.p[0], y = b.p[1] - o.p[1], r = Math.hypot(x, y) || 1; if (r < 5.4 && Math.abs(b.p[2] - o.p[2]) < 5) { const s = (5.4 - r) / r * (b.job && far < 5 ? 0.3 : 8); push[0] += x * s; push[1] += y * s; if (!b.walk && b.phase !== 'free') push[2] += 2 * (5.4 - r) } }
      for (let q = 0; q < 3; q++) { b.v[q] += (push[q] - b.v[q]) * ease; b.p[q] += b.v[q] * t }
      if (!this.piece) b.p[2] = Math.max(b.p[2], this.ground(b.p[0], b.p[1]) + GRASP - this.d / 2)
      else if (!this.piece.round || b.phase === 'free') b.p[2] = Math.max(b.p[2], this.ground(b.p[0], b.p[1]) + STAND - 0.3); else b.p[2] = Math.max(b.p[2], this.floor + STAND)
    })
  }

  /** Adds what is falling and takes away what has gone, then runs `steps` moments of real motion. */
  settleIn() {
    const { x } = this.sim, gone = (i: number) => this.drop.has(this.id[i]) || x[3 * i + 2] > 60 || (this.loose[i] === 1 && (x[3 * i + 2] < (this.piece ? this.floor + 1.5 : 0) || Math.abs(x[3 * i]) > this.half[0] + 20 || Math.abs(x[3 * i + 1]) > this.half[1] + 20))
    let any = this.rain.length > 0; for (let i = 0; i < this.id.length && !any; i++) any = gone(i); if (!any) return
    const keep = this.list().filter((_, i) => !gone(i)); for (const r of this.rain) { if (r.site !== undefined) { this.home.set(this.next, r.site); this.pulls.push({ id: this.next, to: [...r.p], pin: true }) } keep.push({ id: this.next++, el: r.el, coat: true, held: false, p: r.p, v: r.v }) }
    this.rain = []; this.drop.clear(); this.build(keep); if (this.id.length < MOST) this.full = false
  }
  /** How many moments to run for each second you watch. */ get pace() { return this.piece ? 800 : 240 }
  step() {
    const s = this.sim, dt = this.piece ? 1 : DT, calm = this.piece ? 700 : 300; s.step(dt, null)
    // Touches everything that has landed with something at the chosen temperature. What's still falling keeps its speed.
    const a = Math.exp(-dt / calm), b = Math.sqrt((1 - a * a) * KB * this.kelvin * ACC * 12)
    for (let i = 0; i < s.n; i++) if (!s.held[i] && !this.loose[i]) { const c = b / Math.sqrt(s.m[i]); for (let k = 3 * i; k < 3 * i + 3; k++) s.v[k] = a * s.v[k] + c * (this.random() - 0.5) }
  }
}
const bin = (v: number) => Math.max(0, Math.min(SIDE - 1, Math.floor(v / BIN) + SIDE / 2))
