"""Makes the test builds with Blender itself: pip install bpy==5.3.1, then python tests/models/make.py"""
import bpy, math, os
HERE = os.path.dirname(os.path.abspath(__file__))

def colour(name, rgb):
    m = bpy.data.materials.new(name); m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*rgb, 1); return m
def last(name, *mats):
    o = bpy.context.object; o.name = name
    for m in mats: o.data.materials.append(m)
    return o
def rover():
    """A rover 200 mm long. The body has two colours, the wheels sink into it, and one wheel is a mirrored copy."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    red, dark, blue = colour('red', (.6, .02, .02)), colour('dark', (.02, .02, .03)), colour('blue', (.02, .2, .7))
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, .06)); body = last('body', red, dark); body.scale = (.2, .1, .06)
    for p in body.data.polygons: p.material_index = 1 if p.normal.z > .5 else 0
    for x in (-.06, .06):
        bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=.03, depth=.02, location=(x, .055, .03), rotation=(math.pi / 2, 0, 0)); w = last('wheel', dark)
        c = w.copy(); c.data = w.data; bpy.context.collection.objects.link(c); c.location.y = -.055; c.scale.z = -1
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=.03, location=(.05, 0, .1)); last('dome', blue)
def save(name, **more):
    path = os.path.join(HERE, name)
    if name.endswith('glb'): bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', **more)
    elif name.endswith('stl'): bpy.ops.wm.stl_export(filepath=path)
    else: bpy.ops.wm.obj_export(filepath=path, export_materials=False)

rover(); save('rover.glb'); save('rover.stl'); save('rover.obj')
# The same thing with its dome cut open, so it has a gap.
import bmesh
o = bpy.data.objects['dome']; b = bmesh.new(); b.from_mesh(o.data); b.faces.ensure_lookup_table(); bmesh.ops.delete(b, geom=b.faces[:10], context='FACES'); b.to_mesh(o.data); b.free(); save('open.glb')
