import type { Material, Mesh, Object3D } from 'three'

/** One object from a file: three corners per triangle in millimetres with Z up, and which colour starts at which triangle. */
export interface Part { /** Which object in the file it belongs to. */ piece?: string; points: Float32Array; paint: [string | null, number][] }
export interface Found { parts: Part[]; /** It had pictures on it, which we don't keep. */ pictures: boolean }

export const MODEL_FILE = /\.(glb|gltf|stl|obj|3mf|blend|fbx|dae|ply|step|stp|iges|igs|usdz?|usdc|f3d|skp|3ds|max|c4d|rbxm|rbxmx|rbxl)$/i
const HELP = 'Export it as .glb, .stl, .obj or .3mf and bring that in.'

/** Reads a 3D file made somewhere else. */
export async function readModel(name: string, data: ArrayBuffer): Promise<Found> {
  const kind = name.split('.').pop()!.toLowerCase(), T = await import('three'), root = new T.Group(); let pictures = false, metres = false, yUp = false
  if (kind === 'blend') throw new Error("MatterLab can't open .blend files. In Blender, choose File, Export, glTF 2.0, and bring in the .glb it makes.")
  if (!['glb', 'gltf', 'stl', 'obj', '3mf'].includes(kind)) throw new Error(`MatterLab can't open .${kind} files. ${HELP}`)
  try {
    if (kind === 'stl') root.add(new T.Mesh(new (await import('three/examples/jsm/loaders/STLLoader.js')).STLLoader().parse(data)))
    else if (kind === 'obj') { root.add(new (await import('three/examples/jsm/loaders/OBJLoader.js')).OBJLoader().parse(new TextDecoder().decode(data))); yUp = true }
    else if (kind === '3mf') root.add(new (await import('three/examples/jsm/loaders/3MFLoader.js')).ThreeMFLoader().parse(data))
    else {
      metres = yUp = true
      // Someone else's file mustn't make the app fetch things from the internet.
      const inside = new T.LoadingManager(); inside.setURLModifier(u => { if (!/^(data|blob):/.test(u)) throw new Error('It points outside itself'); return u })
      const loader = new (await import('three/examples/jsm/loaders/GLTFLoader.js')).GLTFLoader(inside)
      // Only plain colours are kept, so pictures never get loaded.
      loader.register(() => ({ name: 'no-pictures', loadTexture: () => { pictures = true; return Promise.resolve(null) } }) as never)
      root.add((await loader.parseAsync(data, '')).scene)
    }
  } catch (e) {
    console.warn(e)
    throw new Error(kind === 'gltf' ? 'That .gltf keeps its shapes in a separate file. Export it as .glb instead, which holds everything.' : /draco|meshopt/i.test(String(e)) ? 'That file is compressed. Export it again with compression turned off.' : `That .${kind} file is damaged, or isn't really a .${kind}.`)
  }
  // Blender and most others put Y up in these files. The printer's bed has Z up.
  if (yUp) root.rotation.x = Math.PI / 2; if (metres) root.scale.setScalar(1000)
  root.updateMatrixWorld(true)
  const parts: Part[] = [], v = new T.Vector3()
  root.traverse((o: Object3D) => {
    const m = o as Mesh; if (!m.isMesh || !m.geometry.attributes.position) return
    const g = m.geometry, n = Math.floor((g.index ?? g.attributes.position).count / 3), points = new Float32Array(n * 9), flip = m.matrixWorld.determinant() < 0
    for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
      const at = 3 * t + (flip ? 2 - k : k); m.getVertexPosition(g.index ? g.index.getX(at) : at, v).applyMatrix4(m.matrixWorld).toArray(points, 9 * t + 3 * k)
    }
    if (!n) return; if (!points.every(Number.isFinite)) throw new Error(`That .${kind} file is damaged.`)
    const colour = (x?: Material) => { const c = kind !== 'stl' && (x as unknown as { color?: { getHexString(): string } })?.color?.getHexString(); return c && c !== 'ffffff' ? `#${c}` : null }
    const mats = Array.isArray(m.material) ? m.material : [m.material], groups = Array.isArray(m.material) && g.groups.length ? [...g.groups].sort((a, b) => a.start - b.start) : [{ start: 0, materialIndex: 0 }]
    let top: Object3D = o; while (top.parent && top.parent.parent !== root) top = top.parent
    parts.push({ piece: top.name, points, paint: groups.filter(q => q.start / 3 < n).map(q => [colour(mats[q.materialIndex ?? 0]), Math.floor(q.start / 3)]) })
  })
  if (!parts.length) throw new Error("There aren't any solid shapes in that file.")
  return { parts, pictures }
}
