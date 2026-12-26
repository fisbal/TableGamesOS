"""Draws the pieces of Loto, ray traced with Blender: the velvet bag, the wooden kegs, the glass tokens.

    python3 -m venv v && v/bin/pip install bpy pillow
    v/bin/python scripts/render-loto.py            # everything, into src/client/games/loto/art/
    v/bin/python scripts/render-loto.py keg 24     # one piece (bag, keg, roll, glass), few samples, to try something

The number on a keg is written by the page, on the blank wooden top.
"""
import math
import os
import random
import sys
import tempfile

import bpy
from mathutils import Matrix, Quaternion, Vector, noise
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'client', 'games', 'loto', 'art')
GLASS = {
    'ruby': (0.93, 0.05, 0.09), 'sapphire': (0.05, 0.26, 0.95), 'emerald': (0.03, 0.66, 0.22),
    'amber': (1.0, 0.5, 0.02), 'amethyst': (0.5, 0.12, 0.92), 'lagoon': (0.02, 0.68, 0.74),
}
FRAMES = 14


def sock(node, **kw):
    for k, v in kw.items():
        node.inputs[k.replace('_', ' ')].default_value = v


def mat(name, **kw):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    sock(m.node_tree.nodes['Principled BSDF'], **kw)
    return m, m.node_tree, m.node_tree.nodes['Principled BSDF']


def light(at, size, power, color=(1, 1, 1), to=(0, 0, 0)):
    l = bpy.data.lights.new('l', 'AREA')
    l.shape, l.size, l.size_y, l.energy, l.color = 'RECTANGLE', size[0], size[1], power, color
    o = bpy.data.objects.new('l', l)
    o.location = at
    o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.collection.objects.link(o)


def studio(samples, eye, look=(0, 0, 0), lens=100, sky=0.35):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 10
    s.cycles.sample_clamp_indirect = 6
    s.render.film_transparent = True
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGBA'
    s.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w')
    s.world = w
    w.use_nodes = True
    sock(w.node_tree.nodes['Background'], Color=(1.0, 0.93, 0.82, 1), Strength=sky)
    cam = bpy.data.cameras.new('c')
    cam.lens = lens
    o = bpy.data.objects.new('c', cam)
    o.location = eye
    o.rotation_euler = (Vector(look) - Vector(eye)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.collection.objects.link(o)
    s.camera = o


def shot(size):
    r = bpy.context.scene.render
    r.resolution_x, r.resolution_y = size if isinstance(size, tuple) else (size, size)
    r.filepath = os.path.join(tempfile.mkdtemp(), 'x.png')
    bpy.ops.render.render(write_still=True)
    return Image.open(r.filepath).convert('RGBA')


def grid(name, fn, nu, nv, m, close=True):
    """A smooth surface fn(u, v), u going round."""
    verts = [fn(u / nu, v / nv) for v in range(nv + 1) for u in range(nu)]
    faces = [(v * nu + u, v * nu + (u + 1) % nu, (v + 1) * nu + (u + 1) % nu, (v + 1) * nu + u) for v in range(nv) for u in range(nu if close else nu - 1)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.materials.append(m)
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    return o


def lathe(name, pts, m, n=96):
    # each corner is doubled, so that edges stay crisp and faces stay flat
    fine = []
    for (r0, z0), (r1, z1) in zip(pts, pts[1:]):
        for k in range(5):
            fine.append((r0 + (r1 - r0) * k / 5, z0 + (z1 - z0) * k / 5))
    fine.append(pts[-1])
    nv = len(fine) - 1

    def f(u, v):
        r, z = fine[round(v * nv)]
        a = u * 2 * math.pi
        return (math.cos(a) * r, math.sin(a) * r, z)
    return grid(name, f, n, nv, m)


def wood(seed=0.0, tone=1.0):
    """Turned boxwood: rings on the flat ends, grain along the sides, under a thin varnish."""
    m, nt, body = mat('wood', Roughness=0.34, Coat_Weight=0.55, Coat_Roughness=0.16)
    add, link = nt.nodes.new, nt.links.new
    at, move, ring, fine, mix, ramp, bump = (add(k) for k in ('ShaderNodeTexCoord', 'ShaderNodeMapping', 'ShaderNodeTexWave', 'ShaderNodeTexNoise', 'ShaderNodeMath', 'ShaderNodeValToRGB', 'ShaderNodeBump'))
    move.inputs['Location'].default_value = (0.9 + seed, 0.55 + seed * 0.7, seed * 3)
    move.inputs['Rotation'].default_value = (0.05, 0.04, seed * 5)
    ring.wave_type, ring.rings_direction, ring.wave_profile = 'RINGS', 'Z', 'SAW'
    sock(ring, Scale=3.2, Distortion=1.6, Detail=3.0, Detail_Scale=1.2)
    stretch = add('ShaderNodeMapping')
    stretch.inputs['Scale'].default_value = (22, 22, 1.6)
    sock(fine, Scale=1.6, Detail=5.0)
    mix.operation = 'MULTIPLY_ADD'
    mix.inputs[1].default_value = 0.55
    half = add('ShaderNodeMath')
    half.operation = 'MULTIPLY'
    half.inputs[1].default_value = 0.45
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.1, (0.42 * tone, 0.2 * tone, 0.065 * tone, 1)
    e[1].position, e[1].color = 0.85, (0.72 * tone, 0.44 * tone, 0.18 * tone, 1)
    link(at.outputs['Object'], move.inputs[0])
    link(move.outputs[0], ring.inputs['Vector'])
    link(at.outputs['Object'], stretch.inputs[0])
    link(stretch.outputs[0], fine.inputs['Vector'])
    link(ring.outputs['Fac'], mix.inputs[0])
    link(fine.outputs['Fac'], half.inputs[0])
    link(half.outputs[0], mix.inputs[2])
    link(mix.outputs[0], ramp.inputs[0])
    link(ramp.outputs[0], body.inputs['Base Color'])
    sock(bump, Strength=0.06, Distance=0.02)
    link(fine.outputs['Fac'], bump.inputs['Height'])
    link(bump.outputs[0], body.inputs['Normal'])
    return m


# a small barrel: slightly swollen, chamfered ends, two turned grooves
H = 0.56
SIDE = [(0.0, -H), (0.42, -H), (0.455, -H + 0.035), (0.485, -0.32), (0.488, -0.3), (0.472, -0.285), (0.489, -0.27), (0.505, 0.0), (0.489, 0.27), (0.472, 0.285), (0.488, 0.3), (0.485, 0.32), (0.455, H - 0.035), (0.42, H), (0.0, H)]


def keg(seed=0.0, tone=1.0, loc=(0, 0, 0), turn=None, scale=1.0, ring_color=(0.42, 0.012, 0.02, 1)):
    parts = [lathe('keg', SIDE, wood(seed, tone))]
    ink, _, _ = mat('ink', Base_Color=ring_color, Roughness=0.4)
    for z in (H + 0.001, -H - 0.001):
        parts.append(lathe('ring', [(0.352, z), (0.376, z)], ink))
    rot = (turn or Quaternion()).to_matrix().to_4x4()
    for p in parts:
        p.matrix_world = Matrix.Translation(loc) @ rot @ Matrix.Scale(scale, 4)
    return parts


def key_lights():
    light((-2.4, -1.4, 4.2), (1.7, 1.7), 170, (1, 0.96, 0.9))
    light((3.4, -1.0, 2.0), (0.7, 2.6), 70, (1, 0.88, 0.72))
    light((0.5, 3.4, 2.4), (2.4, 0.6), 60, (0.85, 0.92, 1))


def do_keg(samples):
    # nearly from above: the top is a big readable disc, with a glimpse of the turned side
    up = math.radians(66)
    studio(samples, Vector((0, -math.cos(up), math.sin(up))) * 7.2, (0, 0.0, 0.0), 178)
    key_lights()
    keg(0.3)
    img = shot(420)
    save(img.crop(img.getbbox()), 'keg')


def do_roll(samples):
    up = math.radians(66)
    studio(max(20, samples // 3), Vector((0, -math.cos(up), math.sin(up))) * 7.2, (0, 0, 0), 178)
    key_lights()
    parts = keg(0.3)
    s = bpy.context.scene
    s.render.use_motion_blur = True
    s.render.motion_blur_shutter = 0.5
    axis = Vector((0.9, 0.25, 0.35)).normalized()
    for p in parts:
        p.rotation_mode = 'QUATERNION'
        prev = None
        for f in range(-1, FRAMES + 2):
            q = Quaternion(axis, 2 * math.pi * f / FRAMES)
            if prev and prev.dot(q) < 0:
                q.negate()
            prev = q.copy()
            p.rotation_quaternion = q
            p.keyframe_insert('rotation_quaternion', frame=f + 10)
    size = 200
    sheet = Image.new('RGBA', (size * FRAMES, size))
    for f in range(FRAMES):
        s.frame_set(f + 10)
        sheet.paste(shot(size), (f * size, 0))
    save(sheet, 'keg-roll', 78)


def velvet(color):
    m, nt, body = mat('velvet', Base_Color=(*color, 1), Roughness=0.85, Sheen_Weight=0.8, Sheen_Roughness=0.3, Sheen_Tint=(1.0, 0.25, 0.3, 1))
    n, b = nt.nodes.new('ShaderNodeTexNoise'), nt.nodes.new('ShaderNodeBump')
    sock(n, Scale=90.0, Detail=2.0)
    sock(b, Strength=0.12, Distance=0.01)
    nt.links.new(n.outputs['Fac'], b.inputs['Height'])
    nt.links.new(b.outputs[0], body.inputs['Normal'])
    return m


def rope(path, r, m, twist=26, n=420):
    """A cord of three strands laid along a closed or open path (list of points)."""
    pts = [Vector(p) for p in path]
    for s in range(3):
        cu = bpy.data.curves.new('rope', 'CURVE')
        cu.dimensions, cu.bevel_depth, cu.bevel_resolution, cu.use_fill_caps = '3D', r * 0.62, 5, True
        sp = cu.splines.new('POLY')
        sp.points.add(n - 1)
        for i in range(n):
            k = i / (n - 1) * (len(pts) - 1)
            a, f = min(int(k), len(pts) - 2), k - min(int(k), len(pts) - 2)
            p = pts[a].lerp(pts[a + 1], f)
            t = (pts[a + 1] - pts[a]).normalized()
            x = t.cross(Vector((0.13, 0.21, 0.97))).normalized()
            y = t.cross(x)
            w = i / n * twist * 2 * math.pi + s * 2 * math.pi / 3
            p = p + (x * math.cos(w) + y * math.sin(w)) * r * 0.55
            sp.points[i].co = (*p, 1)
        o = bpy.data.objects.new('rope', cu)
        cu.materials.append(m)
        bpy.context.collection.objects.link(o)


def do_bag(samples):
    up = math.radians(34)
    studio(samples, Vector((0, -math.cos(up), math.sin(up))) * 11 + Vector((0, 0, 0.1)), (0, 0, 0.02), 118, 0.3)
    light((-3.4, -2.6, 4.6), (2.0, 2.0), 420, (1, 0.95, 0.88))
    light((4.4, -1.0, 2.2), (0.8, 3.2), 190, (1, 0.82, 0.62))
    light((0.0, 4.4, 3.2), (3.4, 0.8), 260, (1, 0.86, 0.8))
    light((0.0, -0.6, 4.4), (0.8, 0.8), 60, (1, 0.95, 0.85))
    folds = [(7, 0.4), (11, 1.9), (17, 3.1)]

    def ripple(a, z):
        # folds gather at the neck and open above it
        near = math.exp(-((z - 0.52) / 0.36) ** 2)
        w = sum(math.cos(k * a + p + 0.5 * math.sin(2 * a + p)) / (i + 1.4) for i, (k, p) in enumerate(folds))
        lump = noise.noise(Vector((math.cos(a) * 1.3, math.sin(a) * 1.3, z * 1.5 + 4))) * 0.09
        return w * (0.018 + 0.05 * max(0, min(1, (z + 0.75) / 0.9)) ** 1.5 * (z < 0.53 or 1) * (1 - near) + 0.055 * near + (0.05 * max(0, z - 0.6) / 0.4)) + lump * (1 - near * 0.7)

    # radius by height: a full round belly, a drawn neck, an open ruffle
    prof = [(-1.12, 0.62), (-1.1, 0.86), (-1.0, 1.04), (-0.75, 1.17), (-0.4, 1.17), (-0.05, 1.03), (0.25, 0.84), (0.45, 0.715), (0.54, 0.69), (0.66, 0.74), (0.84, 0.88), (0.98, 0.985)]

    def radius(z):
        for i in range(len(prof) - 1):
            (z0, r0), (z1, r1) = prof[i], prof[i + 1]
            if z <= z1:
                k = (z - z0) / (z1 - z0)
                rm = prof[max(0, i - 1)]
                rp = prof[min(len(prof) - 1, i + 2)]
                m0 = (r1 - rm[1]) / (z1 - rm[0]) * (z1 - z0)
                m1 = (rp[1] - r0) / (rp[0] - z0) * (z1 - z0)
                return (2 * k ** 3 - 3 * k * k + 1) * r0 + (k ** 3 - 2 * k * k + k) * m0 + (-2 * k ** 3 + 3 * k * k) * r1 + (k ** 3 - k * k) * m1
        return prof[-1][1]

    def skin(inset):
        def f(u, v):
            z = -1.12 + 2.1 * v
            a = u * 2 * math.pi
            r = radius(z) + ripple(a, z) - inset
            top = max(0, (z - 0.62) / 0.36)
            return (math.cos(a) * r, math.sin(a) * r, z + top * 0.07 * math.cos(5 * a + 1) + top * 0.04 * math.cos(9 * a))
        return f
    red = velvet((0.15, 0.003, 0.012))
    lining, _, _ = mat('lining', Base_Color=(0.36, 0.15, 0.02, 1), Roughness=0.36, Sheen_Weight=0.4)
    grid('out', skin(0), 420, 220, red)
    grid('in', skin(0.03), 420, 220, lining)
    gold, _, _ = mat('gold', Base_Color=(0.95, 0.6, 0.13, 1), Metallic=0.75, Roughness=0.33)
    # hem of the mouth
    s1 = skin(0.015)
    rope([s1(i / 240 % 1, 1.0) for i in range(241)], 0.026, gold, 90, 1400)
    # the cord round the neck, its bow and its tassels
    ring = [(math.cos(a) * (0.715 + ripple(a, 0.53)), math.sin(a) * (0.715 + ripple(a, 0.53)), 0.53 + 0.02 * math.sin(a)) for a in (i / 160 * 2 * math.pi for i in range(161))]
    rope(ring, 0.05, gold, 44, 1000)
    y = -0.8
    for sx in (-1, 1):
        rope([(sx * t[0], y + t[1], 0.53 + t[2]) for t in [(0.0, 0, 0), (0.12, -0.05, 0.09), (0.27, -0.08, 0.1), (0.33, -0.08, 0.0), (0.24, -0.08, -0.08), (0.1, -0.05, -0.05), (0, 0, 0)]], 0.036, gold, 14, 300)
        end = (sx * 0.27, y - 0.33, -0.18)
        rope([(sx * 0.02, y, 0.51), (sx * 0.1, y - 0.12, 0.34), (sx * 0.2, y - 0.25, 0.08), end], 0.036, gold, 12, 260)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.075, location=end, segments=32, ring_count=20)
        bpy.context.object.data.materials.append(gold)
        bpy.ops.object.shade_smooth()
        random.seed(3 + sx)
        for k in range(150):
            a, r = random.random() * 6.28, random.random() ** 0.5
            x0, y0 = math.cos(a) * r * 0.05, math.sin(a) * r * 0.05
            cu = bpy.data.curves.new('t', 'CURVE')
            cu.dimensions, cu.bevel_depth = '3D', 0.0085
            sp = cu.splines.new('POLY')
            sp.points.add(5)
            for i in range(6):
                q = i / 5
                sp.points[i].co = (end[0] + x0 * (1 + 0.9 * q), end[1] + y0 * (1 + 0.9 * q), end[2] - 0.05 - 0.3 * q + random.uniform(-0.01, 0.01), 1)
            cu.materials.append(gold)
            bpy.context.collection.objects.link(bpy.data.objects.new('t', cu))
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.085, location=(0, y - 0.02, 0.53), segments=32, ring_count=20)
    bpy.context.object.scale = (1, 0.8, 0.9)
    bpy.context.object.data.materials.append(gold)
    bpy.ops.object.shade_smooth()
    # kegs heaped up to the mouth
    random.seed(11)
    heap = [(-0.34, -0.18, 0.72), (0.3, -0.24, 0.7), (0.02, 0.24, 0.8), (-0.42, 0.34, 0.74), (0.46, 0.26, 0.76), (0.0, -0.05, 0.98)]
    for i, c in enumerate(heap):
        q = Quaternion(Vector((random.uniform(-1, 1), random.uniform(-1, 1), 0.2)).normalized(), random.uniform(0.35, 1.5) if i < 5 else 0.45)
        keg(0.17 * i, random.uniform(0.86, 1.05), c, q, 0.36)
    img = shot(760)
    save(img.crop(img.getbbox()), 'bag')


def do_glass(samples):
    """Flat glass pebbles on a cream card. The page writes the number on top."""
    size = 176
    sheet = Image.new('RGBA', (size * len(GLASS), size))
    for i, (name, c) in enumerate(GLASS.items()):
        studio(samples, (0, -1.6, 7), (0, 0, 0.0), 122, 0.6)
        light((-1.8, 1.7, 3.2), (1.0, 1.0), 130)
        light((2.6, -2.0, 2.0), (0.5, 1.8), 60, (1, 0.95, 0.88))
        # the card shines through the glass, but only the pebble is in the picture
        paper, nt, body = mat('paper', Base_Color=(0.95, 0.9, 0.78, 1), Roughness=0.8, Emission_Color=(1, 0.95, 0.82, 1), Emission_Strength=0.3)
        bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 0, -0.24))
        bpy.context.object.data.materials.append(paper)
        bpy.context.object.visible_camera = False
        bpy.context.scene.render.film_transparent = True
        m, nt, _ = mat('glass', Base_Color=(1, 1, 1, 1), Transmission_Weight=1.0, Roughness=0.0, IOR=1.42)
        soak = [-math.log(max(x, 0.004)) / 0.15 for x in c]
        vol = nt.nodes.new('ShaderNodeVolumeAbsorption')
        sock(vol, Color=(*(1 - x / max(soak) for x in soak), 1), Density=max(soak))
        nt.links.new(vol.outputs[0], nt.nodes['Material Output'].inputs['Volume'])
        lathe('pebble', [(math.sin(t) ** 0.8 * 0.98 if t else 0.0, 0.2 * math.cos(t)) for t in (k / 28 * math.pi for k in range(29))], m, 128)
        sheet.paste(shot(size), (i * size, 0))
    save(sheet, 'glass', 90)


def save(img, name, quality=88):
    os.makedirs(OUT, exist_ok=True)
    img.save(os.path.join(OUT, name + '.webp'), quality=quality, method=6)
    print('DONE', name, img.size, flush=True)


JOBS = {'bag': do_bag, 'keg': do_keg, 'roll': do_roll, 'glass': do_glass}
args = sys.argv[1:]
for job in [args[0]] if args else JOBS:
    JOBS[job](int(args[1]) if len(args) > 1 else 160)
