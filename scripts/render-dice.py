"""Draws the dice of Greedy and Trento: white, six colours of clear resin, gold, ice, fire and light, ray traced with Blender.

    python3 -m venv v && v/bin/pip install bpy pillow
    v/bin/python scripts/render-dice.py            # everything, into src/client/ui/dice/
    v/bin/python scripts/render-dice.py ruby 24    # one skin, few samples, to try something

Each skin gets two pictures: <skin>.webp, the six values side by side, and <skin>-roll.webp, the die tumbling.
Opposite faces add up to 7.
"""
import math
import os
import random
import sys
import tempfile

import bpy
from mathutils import Euler, Matrix, Vector
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'client', 'ui', 'dice')
STILL, ROLL, FRAMES = 256, 144, 14
# how much red, green and blue light gets through a die
RESIN = {
    'ruby': (0.9, 0.014, 0.022),
    'sapphire': (0.014, 0.15, 0.9),
    'emerald': (0.02, 0.5, 0.075),
    'amber': (0.97, 0.4, 0.008),
    'cognac': (0.4, 0.07, 0.014),
    'amethyst': (0.36, 0.05, 0.8),
}
N = 150  # mesh squares along a face
a = 0.245
PIPS = {1: [(0, 0)], 2: [(-a, a), (a, -a)], 3: [(-a, a), (0, 0), (a, -a)], 4: [(-a, a), (a, a), (-a, -a), (a, -a)]}
PIPS[5] = PIPS[4] + [(0, 0)]
PIPS[6] = PIPS[4] + [(-a, 0), (a, 0)]
AXES = {1: (0, 0, 1), 6: (0, 0, -1), 2: (0, -1, 0), 5: (0, 1, 0), 3: (1, 0, 0), 4: (-1, 0, 0)}
PIP_R = {'gold': 0.088, 'resin': 0.083}


def die(kind):
    """A cube softly cut by a ball: flat faces, round corners. `pip` = distance to the edge of the nearest pip."""
    ball, n = (0.735, 26) if kind == 'gold' else (0.692, 44)
    r, deep = PIP_R[kind], 0.03 if kind == 'gold' else 0.008
    verts, faces, pip = [], [], []
    for value, axis in AXES.items():
        w = Vector(axis)
        u = Vector((0, 1, 0)) if abs(w.x) else Vector((1, 0, 0))
        v = w.cross(u)
        base = len(verts)
        for i in range(N + 1):
            for j in range(N + 1):
                s, t = math.tan((i / N - 0.5) * math.pi / 2), math.tan((j / N - 0.5) * math.pi / 2)
                d = (w + u * s + v * t).normalized()
                g = sum((abs(c) / 0.5) ** n for c in d) + (1 / ball) ** n
                p = d * g ** (-1 / n)
                q = min(math.hypot(p.dot(u) - x, p.dot(v) - y) for x, y in PIPS[value]) - r
                if q < 0:
                    p -= w * deep * (1 - ((q + r) / r) ** 2) ** 0.5
                verts.append(p)
                pip.append(q)
        for i in range(N):
            for j in range(N):
                k = base + i * (N + 1) + j
                faces.append((k, k + N + 1, k + N + 2, k + 1))
    mesh = bpy.data.meshes.new('die')
    mesh.from_pydata(verts, [], faces)
    mesh.attributes.new('pip', 'FLOAT', 'POINT').data.foreach_set('value', pip)
    obj = bpy.data.objects.new('die', mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=1e-5)
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.object.shade_smooth()
    return obj


def set_(node, **kw):
    for k, v in kw.items():
        node.inputs[k.replace('_', ' ')].default_value = v


def cracks(nt, scale, width, wobble):
    """1 on thin crooked lines, 0 elsewhere."""
    add, link = nt.nodes.new, nt.links.new
    at, noise, warp, cells, line = add('ShaderNodeTexCoord'), add('ShaderNodeTexNoise'), add('ShaderNodeMixRGB'), add('ShaderNodeTexVoronoi'), add('ShaderNodeMapRange')
    set_(noise, Scale=3.0, Detail=4.0)
    warp.blend_type = 'ADD'
    set_(warp, Fac=wobble)
    cells.feature = 'DISTANCE_TO_EDGE'
    set_(cells, Scale=scale)
    set_(line, From_Min=width, From_Max=0.0)
    link(at.outputs['Object'], noise.inputs['Vector'])
    link(at.outputs['Object'], warp.inputs[1])
    link(noise.outputs['Color'], warp.inputs[2])
    link(warp.outputs[0], cells.inputs['Vector'])
    link(cells.outputs['Distance'], line.inputs['Value'])
    return line.outputs[0]


def white(nt, body, dot, out):
    set_(body, Base_Color=(0.9, 0.89, 0.86, 1), Roughness=0.16, Coat_Weight=1.0, Coat_Roughness=0.04, Subsurface_Weight=0.2)
    set_(dot, Base_Color=(0.008, 0.008, 0.012, 1), Roughness=0.12)


def ice(nt, body, dot, out):
    add, link = nt.nodes.new, nt.links.new
    line = cracks(nt, 2.6, 0.035, 0.5)
    rough, bump, noise, soak = add('ShaderNodeMapRange'), add('ShaderNodeBump'), add('ShaderNodeTexNoise'), add('ShaderNodeVolumeAbsorption')
    set_(body, Base_Color=(1, 1, 1, 1), Transmission_Weight=1.0, IOR=1.31, Emission_Color=(0.75, 0.95, 1, 1))
    set_(rough, To_Min=0.1, To_Max=0.6)
    set_(noise, Scale=5.0, Detail=5.0)
    set_(bump, Strength=0.16, Distance=0.05)
    glow = add('ShaderNodeMath')
    glow.operation = 'MULTIPLY'
    glow.inputs[1].default_value = 0.55
    link(line, glow.inputs[0])
    link(glow.outputs[0], body.inputs['Emission Strength'])
    link(line, rough.inputs['Value'])
    link(rough.outputs[0], body.inputs['Roughness'])
    link(noise.outputs['Fac'], bump.inputs['Height'])
    link(bump.outputs[0], body.inputs['Normal'])
    set_(soak, Color=(0.0, 0.8, 0.96, 1), Density=1.25)
    link(soak.outputs[0], out.inputs['Volume'])
    set_(dot, Base_Color=(0.004, 0.05, 0.2, 1), Roughness=0.2)
    # seen through the ice from behind, a pip is only a pale shade: the value on top stays easy to read
    side, mix = add('ShaderNodeNewGeometry'), add('ShaderNodeMixRGB')
    mix.inputs[1].default_value, mix.inputs[2].default_value = (0.004, 0.05, 0.2, 1), (0.25, 0.8, 1, 1)
    link(side.outputs['Backfacing'], mix.inputs[0])
    link(mix.outputs[0], dot.inputs['Base Color'])
    link(mix.outputs[0], dot.inputs['Emission Color'])
    link(side.outputs['Backfacing'], dot.inputs['Emission Strength'])


def fire(nt, body, dot, out):
    add, link = nt.nodes.new, nt.links.new
    line = cracks(nt, 3.4, 0.055, 0.55)
    hot, power = add('ShaderNodeValToRGB'), add('ShaderNodeMath')
    e = hot.color_ramp.elements
    e[0].position, e[0].color = 0.0, (0.5, 0.02, 0.0, 1)
    e[1].position, e[1].color = 0.9, (1.0, 0.27, 0.015, 1)
    power.operation = 'MULTIPLY_ADD'
    power.inputs[1].default_value, power.inputs[2].default_value = 2.2, 0.12
    link(line, hot.inputs[0])
    link(line, power.inputs[0])
    link(hot.outputs[0], body.inputs['Emission Color'])
    link(power.outputs[0], body.inputs['Emission Strength'])
    set_(body, Base_Color=(0.03, 0.012, 0.008, 1), Roughness=0.32, Coat_Weight=0.6, Coat_Roughness=0.1)
    set_(dot, Base_Color=(1, 0.8, 0.4, 1), Emission_Color=(1.0, 0.93, 0.7, 1), Emission_Strength=1.3)


def light_(nt, body, dot, out):
    add, link = nt.nodes.new, nt.links.new
    at, wave, hue = add('ShaderNodeTexCoord'), add('ShaderNodeTexNoise'), add('ShaderNodeValToRGB')
    set_(wave, Scale=1.5, Detail=1.0, Distortion=0.8)
    e = hue.color_ramp.elements
    stops = [(0.3, (1.0, 0.42, 0.75)), (0.42, (1.0, 0.8, 0.4)), (0.5, (1.0, 0.98, 0.85)), (0.58, (0.45, 0.95, 1.0)), (0.7, (0.62, 0.5, 1.0))]
    while len(e) < len(stops):
        e.new(0.5)
    for el, (x, c) in zip(e, stops):
        el.position, el.color = x, (*c, 1)
    link(at.outputs['Object'], wave.inputs['Vector'])
    link(wave.outputs['Fac'], hue.inputs[0])
    link(hue.outputs[0], body.inputs['Emission Color'])
    link(hue.outputs[0], body.inputs['Base Color'])
    set_(body, Emission_Strength=0.42, Roughness=0.1, Metallic=0.3, Coat_Weight=1.0)
    set_(dot, Base_Color=(0.1, 0.015, 0.3, 1), Roughness=0.15)


LOOKS = {'white': white, 'ice': ice, 'fire': fire, 'light': light_}


def material(skin):
    m = bpy.data.materials.new(skin)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    add, link = nt.nodes.new, nt.links.new
    out, mix, body, dot = add('ShaderNodeOutputMaterial'), add('ShaderNodeMixShader'), add('ShaderNodeBsdfPrincipled'), add('ShaderNodeBsdfPrincipled')
    attr, edge = add('ShaderNodeAttribute'), add('ShaderNodeMapRange')
    attr.attribute_name = 'pip'
    edge.inputs['From Min'].default_value, edge.inputs['From Max'].default_value = 0.002, -0.002
    link(attr.outputs['Fac'], edge.inputs['Value'])
    link(edge.outputs['Result'], mix.inputs['Fac'])
    link(body.outputs[0], mix.inputs[1])
    link(dot.outputs[0], mix.inputs[2])
    link(mix.outputs[0], out.inputs['Surface'])
    if skin in LOOKS:
        LOOKS[skin](nt, body, dot, out)
    elif skin == 'gold':
        body.inputs['Base Color'].default_value = (1.0, 0.7, 0.16, 1)
        body.inputs['Metallic'].default_value = 1
        body.inputs['Roughness'].default_value = 0.17
        dot.inputs['Base Color'].default_value = (0.012, 0.006, 0.003, 1)
        dot.inputs['Roughness'].default_value = 0.16
    else:
        soak = [-math.log(c) / 1.1 for c in RESIN[skin]]
        deep = max(soak)
        body.inputs['Base Color'].default_value = (1, 1, 1, 1)
        body.inputs['Transmission Weight'].default_value = 1
        body.inputs['Roughness'].default_value = 0.0
        body.inputs['IOR'].default_value = 1.42
        dot.inputs['Base Color'].default_value = (0.95, 0.95, 0.93, 1)
        dot.inputs['Roughness'].default_value = 0.35
        dot.inputs['Emission Color'].default_value = (1, 1, 1, 1)
        dot.inputs['Emission Strength'].default_value = 0.22
        vol = add('ShaderNodeVolumeAbsorption')
        vol.inputs['Color'].default_value = (*(1 - c / deep for c in soak), 1)
        vol.inputs['Density'].default_value = deep
        link(vol.outputs[0], out.inputs['Volume'])
    return m


def light(at, size, power, color=(1, 1, 1)):
    l = bpy.data.lights.new('l', 'AREA')
    l.shape, l.size, l.size_y, l.energy, l.color = 'RECTANGLE', size[0], size[1], power, color
    o = bpy.data.objects.new('l', l)
    o.location = at
    o.rotation_euler = (-Vector(at)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.collection.objects.link(o)


def studio(samples, gold):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 14
    s.cycles.transmission_bounces = 12
    s.cycles.sample_clamp_indirect = 6
    s.render.film_transparent = True
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGBA'
    s.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w')
    s.world = w
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    # a dark room over a bright floor: the floor is what makes the resin glow and gives gold its dark lines
    out, bg, ramp, sep, geo = (nt.nodes.new(k) for k in ('ShaderNodeOutputWorld', 'ShaderNodeBackground', 'ShaderNodeValToRGB', 'ShaderNodeSeparateXYZ', 'ShaderNodeTexCoord'))
    half = nt.nodes.new('ShaderNodeMapRange')
    half.inputs['From Min'].default_value = -1
    nt.links.new(geo.outputs['Generated'], sep.inputs[0])
    nt.links.new(sep.outputs['Z'], half.inputs['Value'])
    nt.links.new(half.outputs[0], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], bg.inputs[0])
    nt.links.new(bg.outputs[0], out.inputs[0])
    e = ramp.color_ramp.elements
    stops = [(0, (0.35, 0.2, 0.06)), (0.36, (1.0, 0.72, 0.32)), (0.5, (0.16, 0.07, 0.02)), (0.66, (0.6, 0.45, 0.25)), (0.84, (1.15, 1.05, 0.85)), (1, (0.75, 0.62, 0.45))] if gold else \
            [(0, (1.1, 1.1, 1.1)), (0.4, (0.95, 0.95, 0.95)), (0.52, (0.5, 0.5, 0.5)), (0.62, (0.42, 0.42, 0.42)), (0.82, (0.3, 0.3, 0.3)), (1, (0.06, 0.06, 0.07))]
    while len(e) < len(stops):
        e.new(0.5)
    for el, (at, c) in zip(e, stops):
        el.position, el.color = at, (*c, 1)
    light((-2.2, 1.6, 3.4), (1.6, 1.6), 150 if gold else 95)
    light((3.2, -1.6, 1.6), (0.5, 2.6), 60 if gold else 40, (1, 0.93, 0.82))
    light((-1.5, -3.4, 1.2), (2.4, 0.5), 50 if gold else 30)
    if not gold:  # a window reflected in the top face
        light((-0.95, 2.5, 3.5), (1.3, 0.9), 9)
    cam = bpy.data.cameras.new('c')
    cam.lens = 110
    o = bpy.data.objects.new('c', cam)
    up = math.radians(57)
    o.location = Vector((0, -math.cos(up), math.sin(up))) * 5.1
    o.rotation_euler = (-o.location).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.collection.objects.link(o)
    s.camera = o


def shot(path, size):
    r = bpy.context.scene.render
    r.resolution_x = r.resolution_y = size
    r.filepath = path
    bpy.ops.render.render(write_still=True)
    return Image.open(path).convert('RGBA')


# which way each value is turned up, then a quarter-ish turn so that two sides show
UP = {1: Matrix(), 6: Matrix.Rotation(math.pi, 4, 'X'), 2: Matrix.Rotation(-math.pi / 2, 4, 'X'), 5: Matrix.Rotation(math.pi / 2, 4, 'X'),
      3: Matrix.Rotation(-math.pi / 2, 4, 'Y'), 4: Matrix.Rotation(math.pi / 2, 4, 'Y')}


def make(skin, samples):
    gold = skin == 'gold'
    studio(samples, gold)
    obj = die('resin' if skin in RESIN or skin == 'ice' else 'gold')
    obj.data.materials.append(material(skin))
    obj.rotation_mode = 'QUATERNION'
    tmp = os.path.join(tempfile.mkdtemp(), 'x.png')
    sheet = Image.new('RGBA', (STILL * 6, STILL))
    for v in range(1, 7):
        obj.rotation_quaternion = (Matrix.Rotation(math.radians(-20), 4, 'Z') @ UP[v]).to_quaternion()
        sheet.paste(shot(tmp, STILL), ((v - 1) * STILL, 0))
    sheet.save(os.path.join(OUT, f'{skin}.webp'), quality=88, method=6)
    if '--still' in sys.argv:
        return
    # one full tumble around a leaning axis, blurred by its own speed
    s = bpy.context.scene
    s.cycles.samples = max(16, samples // 3)
    s.render.use_motion_blur = True
    s.render.motion_blur_shutter = 0.55
    axis = Vector((0.86, 0.3, 0.41)).normalized()
    lean = Euler((0.5, 0.35, 0.2)).to_quaternion()
    from mathutils import Quaternion
    for f in range(-1, FRAMES + 2):
        obj.rotation_quaternion = Quaternion(axis, 2 * math.pi * f / FRAMES) @ lean
        if f == -1:
            last = obj.rotation_quaternion.copy()
        if last.dot(obj.rotation_quaternion) < 0:
            obj.rotation_quaternion.negate()
        last = obj.rotation_quaternion.copy()
        obj.keyframe_insert('rotation_quaternion', frame=f + 10)
    sheet = Image.new('RGBA', (ROLL * FRAMES, ROLL))
    for f in range(FRAMES):
        s.frame_set(f + 10)
        sheet.paste(shot(tmp, ROLL), (f * ROLL, 0))
    sheet.save(os.path.join(OUT, f'{skin}-roll.webp'), quality=78, method=6)


args = [x for x in sys.argv[1:] if not x.startswith('--')]
os.makedirs(OUT, exist_ok=True)
for name in [args[0]] if args else ['gold', *LOOKS, *RESIN]:
    make(name, int(args[1]) if len(args) > 1 else 160)
    print('DONE', name, flush=True)
