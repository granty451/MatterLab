import { make, type V3 } from '../core/structure'
import { METALS, type Force, type Model } from '../sim/models'
import { ACC, KB, Sim } from '../sim/sim'
import { alloy, GRIP, type Pull } from './alloy'

export type Texture = 'flat' | 'bumps' | 'grooves' | 'rough'
export type Order = 'follow' | 'draw' | 'cover' | 'remove'
export const METAL_NAMES: Record<string, string> = { Ag: 'Silver', Au: 'Gold', Cu: 'Copper', Ni: 'Nickel', Pt: 'Platinum' }
export const MOST = 1700, DT = 4, FLY = 9, DOCK_GAP = 11
export interface Bot { p: V3; v: V3; cargo: string | null; job: Job | null; phase: 'free' | 'fetch' | 'bring' | 'reach' | 'lift' | 'return'; grip: number | null; since: number }
interface Job { site: number; take: boolean }
interface Kept { id: number; el: string; coat: boolean; held: boolean; p: V3; v: V3 }

/** The patch of metal you play with. Real forces on every atom; the bots are pretend and only push and pull on them. Knows nothing about the screen. */
export class World {
  sim!: Sim; id: number[] = []; el: string[] = []; coat: boolean[] = []; readonly d: number; readonly half: [number, number]; readonly dock: V3; readonly sites: [number, number][] = []
  kelvin = 50; pulls: Pull[] = []; bots: Bot[] = []; order: Order = 'follow'; target: [number, number] = [0, 0]; jobs: Job[] = []; all = false; /** Wait by the tray when there's no work, so they don't block the view. */ rest = false; covered = 0; full = false
  private at = new Map<number, number>(); private rho!: Float64Array; private next = 0; private rain: { el: string; p: V3; v: V3 }[] = []; private drop = new Set<number>(); private tries = new Map<number, number>(); private last = -1; private clock = 0; private checked = -1

  constructor(readonly surface: string, public paint: string, texture: Texture, private random: () => number = Math.random) {
    const a = METALS[surface][1], d = this.d = a / Math.SQRT2, nx = 2 * Math.round(17 / d) + 1, ny = 2 * Math.round(20 / d) + 1, list: Kept[] = []; this.half = [(nx - 1) / 2 * d, (ny - 1) / 2 * d]; this.dock = [0, this.half[1] + DOCK_GAP, 9]
    const at = (l: number, i: number, j: number): V3 => { const o = l & 1 ? d / 2 : 0; return [i * d - this.half[0] + o, j * d - this.half[1] + o, l * a / 2] }
    for (let l = -2; l <= 3; l++) for (let i = 0; i < nx - (l & 1); i++) for (let j = 0; j < ny - (l & 1); j++) {
      const x = i - (nx >> 1) + (l & 1 ? 0.5 : 0), y = j - (ny >> 1) + (l & 1 ? 0.5 : 0), rim = i === 0 || j === 0 || i === nx - 1 - (l & 1) || j === ny - 1 - (l & 1)
      if (l > 0) {
        if (rim || texture === 'flat') continue
        const near = (v: number) => Math.abs(((v % 6) + 9) % 6 - 3), wide = [0, 1.6, 1.1, 0.6][l]
        if (texture === 'bumps' && (near(x) > wide || near(y) > wide)) continue
        if (texture === 'grooves' && near(x) > wide) continue
        if (texture === 'rough' && (l > 1 || random() > 0.4)) continue
      }
      list.push({ id: this.next++, el: surface, coat: false, held: l === -2 || (rim && l <= 0), p: at(l, i, j), v: [0, 0, 0] })
    }
    for (let i = 1; i < nx - 2; i++) for (let j = 1; j < ny - 2; j++) { const p = at(1, i, j); this.sites.push([p[0], p[1]]) }
    this.build(list); this.count()
  }

  private build(list: Kept[]) {
    this.id = list.map(a => a.id); this.el = list.map(a => a.el); this.coat = list.map(a => a.coat); this.at = new Map(this.id.map((q, i) => [q, i])); this.pulls = this.pulls.filter(p => this.at.has(p.id))
    const held = Uint8Array.from(list, a => a.held ? 1 : 0), metal = alloy(this.el, held); this.rho = metal.rho
    const force: Force = { ...metal, run: (x, c, p, f, w) => { const e = metal.run(x, c, p, f, w); this.hold(x, f); return e } }
    const model: Model = { name: 'Sutton-Chen', paper: '', doi: '', good: '', bad: '', forces: [force], dt: DT, group: new Int32Array(list.length), groups: 1, tear: null }
    const old = this.sim; this.sim = new Sim(make(list.map(a => [a.el, a.p])), model, this.random); this.sim.held.set(held); this.sim.time = old?.time ?? 0; list.forEach((a, i) => this.sim.v.set(a.v, 3 * i))
  }
  private list(): Kept[] { const { x, v, held } = this.sim; return this.id.map((id, i) => ({ id, el: this.el[i], coat: this.coat[i], held: !!held[i], p: [x[3 * i], x[3 * i + 1], x[3 * i + 2]], v: [v[3 * i], v[3 * i + 1], v[3 * i + 2]] })) }
  /** Springs from fingers and bots, with a limit on how hard they pull and enough drag that atoms don't swing about. */
  private hold(x: Float64Array, f: Float64Array) {
    for (const p of this.pulls) {
      const i = this.at.get(p.id); if (i === undefined || !this.sim) continue
      const { v, m } = this.sim, drag = 2 * Math.sqrt(2 * m[i] / ACC), F = [0, 1, 2].map(k => p.flat && k === 2 ? 0 : 2 * (p.to[k] - x[3 * i + k])), size = Math.hypot(F[0], F[1], F[2]), s = Math.min(1, GRIP / (size || 1))
      p.now = size * s; for (let k = 0; k < 3; k++) f[3 * i + k] += s * F[k] - (p.flat && k === 2 ? 0 : drag * v[3 * i + k])
    }
  }
  index(id: number) { return this.at.get(id) ?? -1 }
  spot(i: number): V3 { const { x } = this.sim; return [x[3 * i], x[3 * i + 1], x[3 * i + 2]] }

  /** The highest atom near a point: its place in the lists, or -1. */
  top(x: number, y: number, wide = 0.73 * this.d, free = false) { const q = this.sim.x; let at = -1, z = -1e9; for (let i = 0; i < this.id.length; i++) if ((q[3 * i] - x) ** 2 + (q[3 * i + 1] - y) ** 2 < wide * wide && q[3 * i + 2] > z && this.settled(i) && !(free && this.sim.held[i])) { z = q[3 * i + 2]; at = i } return at }
  height(x: number, y: number) { const i = this.top(x, y); return i < 0 ? 0 : this.sim.x[3 * i + 2] }
  /** Touching at least a couple of others, so not still falling. */
  private settled(i: number) { return this.rho[i] > 2 * 2 ** (METALS[this.el[i]][4] / 2) || !!this.sim.held[i] }
  inside(x: number, y: number) { return Math.abs(x) < this.half[0] - this.d * 0.6 && Math.abs(y) < this.half[1] - this.d * 0.6 }
  private count() { let n = 0; for (const [x, y] of this.sites) { const i = this.top(x, y); if (i >= 0 && this.coat[i]) n++ } this.covered = n / this.sites.length }

  /** Drops one atom of the coating towards a point. */
  add(x: number, y: number, z?: number, speed = 0.008) {
    if (this.id.length + this.rain.length >= MOST) { this.full = true; return false }
    if (!this.inside(x, y)) return false
    const p: V3 = [x, y, z ?? this.height(x, y) + 9]; if (this.rain.some(r => Math.hypot(r.p[0] - x, r.p[1] - y, r.p[2] - p[2]) < 2.6)) return false
    for (let i = 0, q = this.sim.x; i < this.id.length; i++) if (Math.hypot(q[3 * i] - x, q[3 * i + 1] - y, q[3 * i + 2] - p[2]) < 0.8 * this.d) return false
    this.rain.push({ el: this.paint, p, v: [0, 0, -speed] }); return true
  }
  spray(x: number, y: number) { const r = 4.5 * Math.sqrt(this.random()), t = 2 * Math.PI * this.random(); return this.add(x + r * Math.cos(t), y + r * Math.sin(t)) }
  /** Let go of an atom. One left hanging in the air is dropped back down. */
  release(ids: number[]) { this.pulls = this.pulls.filter(p => !ids.includes(p.id)); for (const q of ids) { const i = this.index(q); if (i >= 0 && !this.settled(i)) { this.sim.v.set([0, 0, -0.008], 3 * i) } } }

  // ---- The bots --------------------------------------------------------------
  crew(n: number) {
    while (this.bots.length < n) { const a = this.bots.length * 2.4; this.bots.push({ p: [this.dock[0] + 7 * Math.cos(a), this.dock[1], this.dock[2] + 5 + 3 * Math.sin(a)], v: [0, 0, 0], cargo: null, job: null, phase: 'free', grip: null, since: 0 }) }
    for (const b of this.bots.splice(n)) this.quit(b)
  }
  private quit(b: Bot, again = false) { if (b.grip !== null) this.release([b.grip]); if (b.job && again) this.jobs.unshift(b.job); b.grip = b.job = null; b.phase = 'free' }
  command(o: Order) { if (o === this.order) return; this.order = o; this.all = false; this.jobs = []; for (const b of this.bots) this.quit(b) }
  coverAll() { this.command('cover'); this.all = true; this.tries.clear(); this.checked = -1 }
  /** Points the bots somewhere. Depending on the order, they gather there, or get work to do there. */
  point(x: number, y: number, begin = false) {
    this.target = [x, y]; if (begin) this.last = -1; if (this.order === 'follow') return
    const wide = this.order === 'draw' ? 0.75 * this.d : 6; let near = -1, best = wide
    this.sites.forEach(([a, b], s) => { const r = Math.hypot(a - x, b - y); if (r < wide && this.order === 'cover') { const i = this.top(a, b); if (!this.coat[i]) this.ask(s) } else if (r < best) { best = r; near = s } })
    if (this.order === 'cover' || near < 0) return
    if (near !== this.last) { this.last = near; if (this.order === 'draw') this.ask(near); else this.sites.forEach(([a, b], s) => { if (Math.hypot(a - x, b - y) < 1.1 * this.d) this.ask(s, true) }) }
  }
  private ask(site: number, take = false) { if (this.jobs.length < 600 && !this.jobs.some(j => j.site === site) && !this.bots.some(b => b.job?.site === site)) this.jobs.push({ site, take }) }
  get busy() { return this.jobs.length + this.bots.filter(b => b.job).length }

  /** Moves the bots on by `t` seconds of real time. */
  fly(t: number) {
    this.clock += t
    if (this.clock > this.checked + 0.5) {
      this.checked = this.clock; this.count()
      if (this.all && this.jobs.length < this.bots.length) {
        const left = this.sites.flatMap(([x, y], s) => (this.tries.get(s) ?? 0) < 8 && !this.coat[this.top(x, y)] ? [s] : []).sort((a, b) => this.sites[b][1] - this.sites[a][1])
        for (const s of left.slice(0, 40)) { this.tries.set(s, (this.tries.get(s) ?? 0) + 1); this.ask(s) }
        if (!left.length && !this.busy) this.all = false
      }
    }
    this.bots.forEach((b, k) => {
      b.since += t; let goal: V3
      const ring = 5 * Math.sqrt(k + 0.4), turn = k * 2.4 + this.clock * 0.35, [tx, ty] = this.target
      if (b.phase === 'free' && !b.job && this.jobs.length) { b.job = this.jobs.shift()!; b.phase = b.job.take ? 'reach' : b.cargo ? 'bring' : 'fetch'; b.since = 0 }
      const site = b.job && this.sites[b.job.site], go = (p: Bot['phase']) => { b.phase = p; b.since = 0 }, near = (g: V3, r: number) => Math.hypot(g[0] - b.p[0], g[1] - b.p[1], g[2] - b.p[2]) < r
      if (b.phase === 'fetch' || b.phase === 'return') { goal = [this.dock[0] + 6 * Math.cos(k * 2.4), this.dock[1] + 2.5 * Math.sin(k * 2.4), this.dock[2] + 4]; if (near(goal, 2.5)) { if (b.phase === 'fetch') { b.cargo = this.paint; go('bring') } else { b.cargo = null; b.job = null; go('free') } } }
      else if (b.phase === 'bring') { // Carry it over, then let go just above the surface.
        const h = this.height(...site!); goal = [site![0], site![1], h + 0.8 * this.d + GRASP]
        if (Math.hypot(goal[0] - b.p[0], goal[1] - b.p[1]) > 3) goal[2] += 4
        else if (near(goal, 0.7) || b.since > 5) { const ok = this.add(site![0], site![1], h + 0.8 * this.d, 0.002); if (ok || b.since > 5 || this.full) { if (ok) b.cargo = null; b.job = null; go('free') } }
      } else if (b.phase === 'reach') {
        const i = this.top(site![0], site![1], this.d, true); if (i < 0 || b.since > 6) { b.job = null; go('free'); goal = [...b.p] } else { const p = this.spot(i); goal = [p[0], p[1], p[2] + GRASP]; if (near(goal, 0.7) && !this.pulls.some(q => q.id === this.id[i])) { b.grip = this.id[i]; this.pulls.push({ id: b.grip, to: p }); go('lift') } }
      } else if (b.phase === 'lift') {
        const pull = this.pulls.find(p => p.id === b.grip), i = b.grip === null ? -1 : this.index(b.grip); if (!pull || i < 0 || b.since > 7) { this.quit(b); goal = [...b.p] } else {
          const p = this.spot(i), up = Math.min(pull.to[2] + 9 * t, p[2] + 2.5); pull.to[2] = up; goal = [pull.to[0], pull.to[1], p[2] + GRASP]
          if (!this.settled(i) && p[2] > this.height(p[0], p[1]) + 5) { b.cargo = this.el[i]; this.drop.add(b.grip!); this.pulls = this.pulls.filter(q => q !== pull); b.grip = null; go('return') }
        }
      } else if (this.rest || this.order !== 'follow') goal = [this.dock[0] + 1.6 * ring * Math.cos(k * 2.4), this.dock[1] + 3 + 0.5 * ring * Math.sin(k * 2.4), this.dock[2] + 6 + Math.sin(this.clock * 2 + k)]
      else goal = [tx + ring * Math.cos(turn), ty + ring * Math.sin(turn), this.height(tx, ty) + FLY + Math.sin(this.clock * 2 + k)]
      const top = b.phase === 'lift' ? 12 : 60, D = [0, 1, 2].map(q => goal[q] - b.p[q]), far = Math.hypot(D[0], D[1], D[2]), want = Math.min(top, far * 7), ease = 1 - Math.exp(-t * 9)
      for (const o of this.bots) if (o !== b && b.phase !== 'lift') { const x = b.p[0] - o.p[0], y = b.p[1] - o.p[1], z = b.p[2] - o.p[2], r = Math.hypot(x, y, z) || 1; if (r < 6) { const s = (6 - r) / r * (far < 3 && b.job ? 0.2 : 2.5); D[0] += x * s * far / (want || 1); D[1] += y * s * far / (want || 1); D[2] += Math.abs(z) * s } }
      for (let q = 0; q < 3; q++) { b.v[q] += ((far ? D[q] / far : 0) * want - b.v[q]) * ease; b.p[q] += b.v[q] * t }
      const floor = this.height(b.p[0], b.p[1]) + GRASP; if (b.p[2] < floor && this.inside(b.p[0], b.p[1])) b.p[2] = floor
    })
  }

  /** Adds what is falling and takes away what has gone, then runs `steps` moments of real motion. */
  settleIn() {
    const { x } = this.sim, gone = (i: number) => this.drop.has(this.id[i]) || x[3 * i + 2] > 45 || x[3 * i + 2] < -12 || Math.abs(x[3 * i]) > this.half[0] + 9 || Math.abs(x[3 * i + 1]) > this.half[1] + 9
    let any = this.rain.length > 0; for (let i = 0; i < this.id.length && !any; i++) any = gone(i); if (!any) return
    const keep = this.list().filter((_, i) => !gone(i)); for (const r of this.rain) keep.push({ id: this.next++, el: r.el, coat: true, held: false, p: r.p, v: r.v })
    this.rain = []; this.drop.clear(); this.build(keep); if (this.id.length < MOST) this.full = false
  }
  step() {
    const s = this.sim; s.step(DT, null)
    // Touches everything that has landed with something at the chosen temperature. What's still falling keeps its speed.
    const a = Math.exp(-DT / 300), b = Math.sqrt((1 - a * a) * KB * this.kelvin * ACC * 12)
    for (let i = 0; i < s.n; i++) if (!s.held[i] && this.settled(i)) { const c = b / Math.sqrt(s.m[i]); for (let k = 3 * i; k < 3 * i + 3; k++) s.v[k] = a * s.v[k] + c * (this.random() - 0.5) }
  }
}
/** How far a carried atom hangs below the middle of its bot, Å. */
export const GRASP = 3.6
