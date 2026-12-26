"""Ray-traced portraits of the film-style people, from the shapes the app itself builds (demo/toon.html?dump=1).
Usage: python render-film.py shapes.json out.png [size] [samples] [view: bust|head|full]   (Python with bpy)"""
import base64, json, math, sys, tempfile
import bpy, numpy as np
src, out = sys.argv[1], sys.argv[2]
size = int(sys.argv[3]) if len(sys.argv) > 3 else 700
samples = int(sys.argv[4]) if len(sys.argv) > 4 else 64
view = sys.argv[5] if len(sys.argv) > 5 else 'bust'
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
lin = lambda c: tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)
hexa = lambda h: lin([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]) + (1,)
root = bpy.data.objects.new('r', None); sc.collection.objects.link(root)

def material(d, i):
    m = bpy.data.materials.new(str(i)); m.use_nodes = True
    t = m.node_tree; N, L = t.nodes, t.links
    p = N['Principled BSDF']; color = hexa(d['color'] or 'ffffff')
    p.inputs['Base Color'].default_value = color
    p.inputs['Roughness'].default_value = d['rough'] if d['rough'] is not None else 0.5
    p.inputs['Metallic'].default_value = d['metal'] or 0
    base = None
    if d['col']:
        a = N.new('ShaderNodeVertexColor'); a.layer_name = 'col'; base = a.outputs['Color']
    if d['map']:
        f = tempfile.NamedTemporaryFile(suffix='.png', delete=False); f.write(base64.b64decode(d['map'].split(',')[1])); f.close()
        im = N.new('ShaderNodeTexImage'); im.image = bpy.data.images.load(f.name); im.extension = 'REPEAT'
        if d['tag'] == 'hair':
            u = N.new('ShaderNodeUVMap'); mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1.6, 1, 1)
            L.new(u.outputs[0], mp.inputs[0]); L.new(mp.outputs[0], im.inputs[0])
            b = N.new('ShaderNodeBump'); b.inputs['Strength'].default_value = 0.35; b.inputs['Distance'].default_value = 0.002
            L.new(im.outputs[0], b.inputs['Height']); L.new(b.outputs[0], p.inputs['Normal'])
            mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 0.8
            L.new(base, mx.inputs[6]); L.new(im.outputs[0], mx.inputs[7]); base = mx.outputs[2]
        else: base = im.outputs[0]
    tag = d['tag']
    if tag == 'film-skin':
        p.inputs['Subsurface Weight'].default_value = 0.55
        p.inputs['Subsurface Radius'].default_value = (1.0, 0.35, 0.2)
        p.inputs['Subsurface Scale'].default_value = 0.014
        p.inputs['Roughness'].default_value = 0.46; p.inputs['Specular IOR Level'].default_value = 0.38
        p.inputs['Coat Weight'].default_value = 0.06; p.inputs['Coat Roughness'].default_value = 0.35
    if tag == 'hair':
        p.inputs['Roughness'].default_value = 0.42; p.inputs['Specular IOR Level'].default_value = 0.4
        p.inputs['Subsurface Weight'].default_value = 0.15; p.inputs['Subsurface Scale'].default_value = 0.01
    if tag.startswith('knit'):
        p.inputs['Sheen Weight'].default_value = 0.35; p.inputs['Sheen Roughness'].default_value = 0.5; p.inputs['Roughness'].default_value = 0.95
        a = N.new('ShaderNodeAttribute'); a.attribute_name = 'knit'
        b = N.new('ShaderNodeBump'); b.inputs['Strength'].default_value = 0.6; b.inputs['Distance'].default_value = 0.0022
        # stitches: v shapes, worked out from where the cloth lies on the resting body
        s = N.new('ShaderNodeSeparateXYZ'); L.new(a.outputs['Vector'], s.inputs[0])
        def M(op, x, y=None, z=None):
            n = N.new('ShaderNodeMath'); n.operation = op
            for k, v in enumerate((x, y, z)):
                if v is None: continue
                if isinstance(v, (int, float)): n.inputs[k].default_value = v
                else: L.new(v, n.inputs[k])
            return n.outputs[0]
        g = 0.0068
        x = M('MULTIPLY', M('ABSOLUTE', M('SUBTRACT', M('FRACT', M('DIVIDE', s.outputs[0], g)), 0.5)), 2.0)
        ridge = M('SUBTRACT', 0.5, M('MULTIPLY', M('COSINE', M('MULTIPLY', x, 6.28318)), 0.5))
        row = M('ADD', 0.6, M('MULTIPLY', M('COSINE', M('MULTIPLY', M('SUBTRACT', M('DIVIDE', s.outputs[1], g / 1.3), M('MULTIPLY', x, 0.7)), 6.28318)), 0.4))
        h = M('MULTIPLY', ridge, row)
        L.new(h, b.inputs['Height']); L.new(b.outputs[0], p.inputs['Normal'])
        mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'
        mx.inputs[6].default_value = tuple(c * 0.62 for c in color[:3]) + (1,); mx.inputs[7].default_value = tuple(min(1, c * 1.12) for c in color[:3]) + (1,)
        L.new(h, mx.inputs[0]); base = mx.outputs[2]
    if d['map'] and tag != 'hair': p.inputs['Coat Weight'].default_value = 1; p.inputs['Coat Roughness'].default_value = 0.02; p.inputs['Roughness'].default_value = 0.35
    if d['basic']: p.inputs['Emission Color'].default_value = (1, 1, 1, 1); p.inputs['Emission Strength'].default_value = 1.6
    if d['clear']:
        N.clear(); o = N.new('ShaderNodeOutputMaterial'); a = N.new('ShaderNodeBsdfTransparent'); b = N.new('ShaderNodeBsdfGlossy'); b.inputs['Roughness'].default_value = 0.02
        f = N.new('ShaderNodeMixShader'); f.inputs[0].default_value = 0.05; L.new(a.outputs[0], f.inputs[1]); L.new(b.outputs[0], f.inputs[2]); L.new(f.outputs[0], o.inputs[0]); return m
    if base is not None: L.new(base, p.inputs['Base Color'])
    return m

class D(dict):
    __missing__ = lambda s, k: None
for i, d in enumerate(json.load(open(src))):
    d = D(d); P = np.array(d['pos']).reshape(-1, 3); P = np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1)
    I = np.array(d['idx'] if d['idx'] else range(len(P))).reshape(-1, 3)
    a, b, c = P[I[:, 0]], P[I[:, 1]], P[I[:, 2]]
    I = I[np.linalg.norm(np.cross(b - a, c - a), axis=1) > 1e-12]
    if len(P) == 0 or len(I) == 0: continue
    me = bpy.data.meshes.new(str(i)); me.from_pydata(P.tolist(), [], I.tolist())
    if d['col']:
        C = np.array(d['col']).reshape(-1, 3); a = me.color_attributes.new('col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([C, np.ones((len(C), 1))], 1).astype('f').ravel())
    if d['uv']:
        U = np.array(d['uv']).reshape(-1, 2); l = me.uv_layers.new(name='UVMap'); vi = np.zeros(len(me.loops), int); me.loops.foreach_get('vertex_index', vi); l.data.foreach_set('uv', U[vi].astype('f').ravel())
    if d['bp'] and d['tag'].startswith('knit'):
        # one way of knitting for the trunk, another round the sleeves, chosen face by face
        B = np.array(d['bp']).reshape(-1, 3); mid = B[I].mean(1); arm = np.repeat((np.abs(mid[:, 0]) > 0.2) & (mid[:, 1] > 1.3), 3)
        ang = np.arctan2(B[:, 2] + 0.05, B[:, 1] - 1.438) * 0.05
        vi = np.zeros(len(me.loops), int); me.loops.foreach_get('vertex_index', vi); B = B[vi]; ang = ang[vi]
        back = np.repeat(np.abs(ang.reshape(-1, 3)).max(1) > 0.11, 3); ang = np.where(back & (ang < 0), ang + 0.1 * np.pi, ang)
        K = np.stack([np.where(arm, ang, B[:, 0]), np.where(arm, B[:, 0], B[:, 1]), 0 * B[:, 0]], 1)
        a = me.attributes.new('knit', 'FLOAT_VECTOR', 'CORNER'); a.data.foreach_set('vector', K.astype('f').ravel())
    me.shade_smooth(); me.materials.append(material(d, i))
    o = bpy.data.objects.new(str(i), me); sc.collection.objects.link(o)

def light(loc, at, power, wide, color):
    l = bpy.data.lights.new('l', 'AREA'); l.energy = power; l.size = wide; l.color = color
    o = bpy.data.objects.new('l', l); o.location = loc; sc.collection.objects.link(o)
    from mathutils import Vector
    o.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
at = (0, 0, 1.62) if view != 'full' else (0, 0, 1.0)
light((1.3, -2.0, 2.7), at, 62, 1.3, (1, 0.965, 0.92))
light((-1.9, -1.8, 1.7), at, 26, 1.8, (1, 0.92, 0.9))
light((-1.3, 1.5, 2.5), at, 60, 0.8, (0.9, 0.94, 1))
light((1.7, 1.3, 2.2), at, 46, 0.8, (1, 0.82, 0.6))
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (1, 0.96, 0.92, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.42
cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
cy, ly, dist, ang = dict(bust=(1.7, 1.6, 2.1, 20), head=(1.72, 1.69, 1.5, 20), full=(1.15, 0.94, 6, 20))[view]
co.location = (0, -dist, cy); co.rotation_euler = (math.pi / 2 + math.atan2(ly - cy, dist), 0, 0)
cam.sensor_fit = 'VERTICAL'; cam.angle = math.radians(ang)
r = sc.render; r.resolution_x = size if view != 'full' else size // 2; r.resolution_y = int(size * 1.15) if view == 'bust' else size
r.film_transparent = True; r.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 6
sc.view_settings.view_transform = 'Khronos PBR Neutral'; sc.view_settings.exposure = 0.05
r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'; r.filepath = out
bpy.ops.render.render(write_still=True)
