"""Blender helpers: turn arrays into objects, light them like a photo studio, and take a picture."""
import bpy, math
import numpy as np


def clear(samples=48):
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene
    s.render.engine = 'CYCLES'; s.cycles.samples = samples; s.cycles.use_denoising = True; s.cycles.max_bounces = 6; s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Medium High Contrast'
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.05, .055, .065, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 1
    return s


def upright(p):
    """The app's y-up millimetres to Blender's z-up metres."""
    p = np.asarray(p, float); return np.stack([p[..., 0], -p[..., 2], p[..., 1]], -1) / 1000


def mesh(name, points, faces, uv=None, smooth=True, material=None, attributes=None):
    m = bpy.data.meshes.new(name); m.from_pydata(upright(points).tolist(), [], np.asarray(faces).tolist()); m.update()
    if uv is not None: m.uv_layers.new(name='uv').data.foreach_set('uv', np.asarray(uv, float).reshape(-1))
    for k, v in (attributes or {}).items(): m.attributes.new(k, 'FLOAT', 'POINT').data.foreach_set('value', np.asarray(v, float))
    m.polygons.foreach_set('use_smooth', [smooth] * len(m.polygons)); o = bpy.data.objects.new(name, m); bpy.context.scene.collection.objects.link(o)
    if material: m.materials.append(material)
    return o


def paint(name, colour=(.8, .8, .8), image=None, rough=.5, metal=0, alpha=False, coat=0, sss=0, glow=0, tint=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; b = t.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*colour, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; b.inputs['Coat Weight'].default_value = coat
    if sss: b.inputs['Subsurface Weight'].default_value = sss; b.inputs['Subsurface Radius'].default_value = (.01, .004, .002); b.inputs['Subsurface Scale'].default_value = 1
    if glow: b.inputs['Emission Color'].default_value = (*colour, 1); b.inputs['Emission Strength'].default_value = glow
    if image:
        i = t.nodes.new('ShaderNodeTexImage'); i.image = bpy.data.images.load(image, check_existing=True) if isinstance(image, str) else image; out = i.outputs[0]
        if tint: x = t.nodes.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = 1; x.inputs[7].default_value = (*tint, 1); t.links.new(out, x.inputs[6]); out = x.outputs[2]
        t.links.new(out, b.inputs['Base Color'])
        if alpha: t.links.new(i.outputs[1], b.inputs['Alpha'])
    return m


def light(at, to, size, power, colour=(1, 1, 1)):
    from mathutils import Vector
    d = bpy.data.lights.new('l', 'AREA'); d.shape = 'RECTANGLE'; d.size, d.size_y = size; d.energy = power; d.color = colour
    o = bpy.data.objects.new('l', d); bpy.context.scene.collection.objects.link(o); o.location = at; o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat('-Z', 'Y').to_euler(); return o


def lights():
    light((-2.6, -3.2, 3), (0, 0, 1.1), (1.2, 2.4), 260); light((3.4, -1.6, 1.6), (0, 0, 1), (.6, 2.6), 90, (.85, .92, 1)); light((2.2, 2.6, 2.4), (0, 0, 1.2), (.8, 2.2), 260, (.8, .9, 1)); light((-2.4, 2.4, 1.6), (0, 0, 1), (.6, 2.2), 160); light((0, 0, 4), (0, 0, 0), (2.5, 2.5), 90)
    import bmesh
    m = bpy.data.meshes.new('floor'); m.from_pydata([(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [], [(0, 1, 2, 3)]); o = bpy.data.objects.new('floor', m); bpy.context.scene.collection.objects.link(o); m.materials.append(paint('floor', (.09, .095, .1), rough=.45))


def shoot(path, target, distance, angle=20, height=0, size=(700, 1100), lens=70):
    from mathutils import Vector
    s = bpy.context.scene; c = bpy.data.cameras.new('c'); c.lens = lens; c.sensor_fit = 'VERTICAL'; c.sensor_height = 36; o = bpy.data.objects.new('c', c); s.collection.objects.link(o); a = math.radians(angle)
    t = Vector(target); o.location = t + Vector((math.sin(a) * distance, -math.cos(a) * distance, height)); o.rotation_euler = (t - o.location).to_track_quat('-Z', 'Y').to_euler(); s.camera = o
    s.render.resolution_x, s.render.resolution_y = size; s.render.filepath = path; bpy.ops.render.render(write_still=True); bpy.data.objects.remove(o)
