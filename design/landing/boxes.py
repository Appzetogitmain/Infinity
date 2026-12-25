"""Boxes on a blue pallet, the picture of Warehousing. blender -b --factory-startup -P boxes.py -- <out.png> <size> <samples>"""
import bpy, sys, math, random
from mathutils import Vector
out, size, samples = sys.argv[-3], int(sys.argv[-2]), int(sys.argv[-1])
random.seed(4)
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene

def material(name, rgb, rough=.6, noise=0, spec=.4):
    m = bpy.data.materials.new(name); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links
    b = next(x for x in n if x.type == 'BSDF_PRINCIPLED'); b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = rough
    b.inputs['Specular IOR Level'].default_value = spec
    if noise:
        t = n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 7; t.inputs['Detail'].default_value = 6
        r = n.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].color = (*[c * (1 - noise) for c in rgb], 1); r.color_ramp.elements[1].color = (*[min(1, c * (1 + noise)) for c in rgb], 1)
        l.new(t.outputs['Fac'], r.inputs['Fac']); l.new(r.outputs['Color'], b.inputs['Base Color'])
    return m

card = [material(f'card{i}', c, .72, .07, .25) for i, c in enumerate([(.55, .275, .095), (.63, .335, .125), (.49, .235, .08)])]
tape = material('tape', (.82, .60, .33), .32, 0, .5); blue = material('blue', (.012, .045, .235), .36, .05, .5); white = material('white', (.93, .93, .95), .5); ink = material('ink', (.02, .04, .22), .5)

def cube(at, dim, mat, bevel=.02, turn=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at, rotation=(0, 0, turn)); o = bpy.context.object; o.scale = dim; bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 4; o.data.materials.append(mat); bpy.ops.object.shade_smooth(); return o

def box(x, y, z, w, d, h, mat, turn=0):
    """A closed box standing on z, with tape over the top and a white label on the front."""
    e = .004; R = lambda dx, dy: (x + dx * math.cos(turn) - dy * math.sin(turn), y + dx * math.sin(turn) + dy * math.cos(turn))
    cube((x, y, z + h / 2), (w, d, h), mat, .035, turn)
    cube((x, y, z + h + e / 2), (w * .17, d - .05, e), tape, .001, turn)                                                 # tape on top
    cube((*R(0, -d / 2 - e / 2), z + h * .86), (w * .17, e, h * .28), tape, .001, turn)                                   # and down the front
    cube((*R(w * .26, -d / 2 - e / 2), z + h * .27), (w * .28, e, h * .24), white, .002, turn)
    for k in range(3): cube((*R(w * .26 - w * .02 * k, -d / 2 - e * 1.5), z + h * (.335 - .055 * k)), (w * (.2 - .04 * k), e, h * .02), ink, .0005, turn)

# pallet
for i in range(5): cube((-1.12 + .56 * i, 0, .36), (.46, 1.75, .1), blue, .02)
for yy in (-.76, 0, .76):
    cube((0, yy, .26), (2.72, .2, .09), blue, .02)
    for xx in (-1.22, 0, 1.22): cube((xx, yy, .13), (.3, .2, .2), blue, .02)
Z = .41
box(-.66, -.02, Z, 1.24, 1.42, 1.02, card[0]); box(.67, .04, Z, 1.18, 1.36, .84, card[1]); box(-.5, .02, Z + 1.03, 1.0, 1.05, .74, card[2], .16); box(.72, .06, Z + .85, .78, .8, .56, card[0], -.2)

# camera: three quarter view from a little above, like the other pictures
T = Vector((0, 0, 1.07)); a = math.radians(33); el = math.radians(17); D = 13
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); S.collection.objects.link(cam); S.camera = cam
cam.location = T + D * Vector((math.sin(a) * math.cos(el), -math.cos(a) * math.cos(el), math.sin(el))); cam.rotation_euler = (T - cam.location).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = 105
def light(at, power, size, colour=(1, 1, 1)):
    d = bpy.data.lights.new('l', 'AREA'); d.energy = power; d.size = size; d.color = colour; o = bpy.data.objects.new('l', d); S.collection.objects.link(o); o.location = at; o.rotation_euler = (Vector((0, 0, .9)) - o.location).to_track_quat('-Z', 'Y').to_euler()
light((-4.5, -5, 6.5), 820, 4, (1, .97, .92)); light((6, -4, 3), 330, 5, (.86, .92, 1)); light((1, 6, 5), 420, 4)
W = bpy.data.worlds.new('w'); S.world = W; W.use_nodes = True; W.node_tree.nodes['Background'].inputs[0].default_value = (.9, .94, 1, 1); W.node_tree.nodes['Background'].inputs[1].default_value = .55
S.render.engine = 'CYCLES'; S.cycles.samples = samples; S.cycles.use_denoising = True; S.render.film_transparent = True; S.render.resolution_x = S.render.resolution_y = size
S.view_settings.view_transform = 'Standard'; S.view_settings.look = 'None'
try:
    p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'CUDA'; p.get_devices(); [setattr(d, 'use', d.type != 'CPU') for d in p.devices]; S.cycles.device = 'GPU'
except Exception as e: print('CPU', e)
S.render.image_settings.file_format = 'PNG'; S.render.image_settings.color_mode = 'RGBA'; S.render.filepath = out; bpy.ops.render.render(write_still=True)
