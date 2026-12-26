"""paint.py in.png out.png strength seed size steps "prompt" """
import sys, time, torch, numpy as np
from PIL import Image
from diffusers import StableDiffusionXLImg2ImgPipeline as P, EulerDiscreteScheduler
import os
d=os.path.dirname(os.path.abspath(__file__))+'/m/sdxl'
torch.set_num_threads(4)
t=time.time()
p=P.from_pretrained(d,torch_dtype=torch.bfloat16,variant='fp16',use_safetensors=True)
p.scheduler=EulerDiscreteScheduler.from_config(p.scheduler.config,timestep_spacing='trailing')
p.set_progress_bar_config(disable=True); p.vae.enable_slicing()
print('load',round(time.time()-t),flush=True)
for job in open(sys.argv[1]).read().strip().split('\n'):
    src,out,st,seed,size,steps,prompt=[x.strip() for x in job.split('|')]
    size=int(size); im=Image.open(src).convert('RGBA'); bg=Image.new('RGBA',im.size,(222,214,204,255)); bg.alpha_composite(im); im=bg.convert('RGB').resize((size,size),Image.LANCZOS)
    t=time.time()
    r=p(prompt=prompt,image=im,strength=float(st),num_inference_steps=int(steps),guidance_scale=0,generator=torch.Generator().manual_seed(int(seed))).images[0]
    r.save(out); print(out,round(time.time()-t),flush=True)
