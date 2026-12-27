"""python sg.py steps seed kira ... : a 3D shape for our own cut-out portraits (TripoSG, MIT licence, on this machine only)"""
import sys, time, os
sys.path[:0] = ['TripoSG']
import numpy as np, torch
from PIL import Image
from skimage.measure import marching_cubes
from triposg.pipelines.pipeline_triposg import TripoSGPipeline
import triposg.schedulers.scheduling_rectified_flow, triposg.models.transformers, triposg.models.autoencoders
torch.set_num_threads(4)
B = torch.bfloat16
def load():
    p = TripoSGPipeline.from_pretrained('sg', torch_dtype=torch.float32); p.transformer.to(B); p.image_encoder_dinov2.to(B); return p
def frame(im):
    im = im.convert('RGBA'); a = np.asarray(im)[..., 3]; ys, xs = np.where(a > 8); x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    s = int(max(x1 - x0, y1 - y0) * 1.2); l, t = int((x0 + x1 - s) / 2), int((y0 + y1 - s) / 2)
    o = Image.new('RGBA', (s, s), 'white'); o.alpha_composite(im.crop((l, t, l + s, t + s))); return o.convert('RGB').resize((1024, 1024)), (l, t, s)
def ask(vae, z, p):
    with torch.autocast("cpu", dtype=torch.bfloat16): return torch.cat([vae.decode(z, sampled_points=q[None]).sample[0, :, 0].float() for q in p.split(60000)])
def grid(vae, z, n=184, coarse=46):
    L = 1.005; f = lambda p: ask(vae, z, p)
    ax = torch.linspace(-L, L, coarse); g = f(torch.stack(torch.meshgrid(ax, ax, ax, indexing='ij'), -1).reshape(-1, 3)).view(coarse, coarse, coarse)
    while coarse < n:
        m = min(coarse * 2, n); ax = torch.linspace(-L, L, m); F = torch.nn.functional; big = lambda x: F.interpolate(x, size=(m,) * 3, mode='trilinear', align_corners=True)[0, 0]
        up = big(g[None, None]); s = (g > 0).float()[None, None]; near = big(F.max_pool3d(s, 3, 1, 1) + F.max_pool3d(1 - s, 3, 1, 1) - 1) > .01
        up[near] = f(ax[near.nonzero()]); g = up; coarse = m
    v, t, _, _ = marching_cubes(g.numpy(), 0); return v / (n - 1) * 2 * L - L, t
@torch.no_grad()
def shape(p, im, steps, seed, guide=7.):
    sq, box = frame(im); emb = p.image_encoder_dinov2(p.feature_extractor_dinov2(sq, return_tensors='pt').pixel_values.to(B)).last_hidden_state
    p.scheduler.set_timesteps(steps); lat = torch.randn((1, 2048, 64), generator=torch.Generator().manual_seed(seed)); em = torch.cat([torch.zeros_like(emb), emb])
    for t in p.scheduler.timesteps:
        a = time.time(); u, c = p.transformer(torch.cat([lat] * 2).to(B), t.expand(2), encoder_hidden_states=em, return_dict=False)[0].float().chunk(2); lat = p.scheduler.step(u + guide * (c - u), t, lat, return_dict=False)[0]
    print('step', round(time.time() - a, 1), 's', flush=True); a = time.time(); v, f = grid(p.vae, lat); print('surface', round(time.time() - a), 's', len(f), flush=True); return v, f, box
if __name__ == '__main__':
    steps, seed = int(sys.argv[1]), int(sys.argv[2]); p = load(); os.makedirs('out', exist_ok=True)
    for i in sys.argv[3:]:
        a = time.time(); v, f, box = shape(p, Image.open(os.path.dirname(os.path.abspath(__file__)) + f'/../../src/client/ui/people/{i}.webp'), steps, seed); np.savez(f'out/{i}.npz', v=v.astype('f4'), f=f.astype('i4'), box=box); print(i, round(time.time() - a), 's', flush=True)
