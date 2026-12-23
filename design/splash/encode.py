"""Blender frames -> splash.webp + splash-still.png. Usage: python encode.py <output folder>"""
import sys, cv2, numpy as np
from PIL import Image
from comp import comp, flat
from concurrent.futures import ThreadPoolExecutor
out=sys.argv[1]; N=75; fr=list(ThreadPoolExecutor(4).map(lambda f:Image.fromarray(cv2.cvtColor(comp(f,900),cv2.COLOR_BGR2RGB)),range(N)))
fr[0].save(out+'/splash.webp',save_all=True,append_images=fr[1:],duration=[33,33,34]*(N//3),loop=1,quality=88,method=4,kmin=0,kmax=1)  # full frames: no blocks in the soft shadows
Image.fromarray(cv2.cvtColor(flat(900).round().astype(np.uint8),cv2.COLOR_BGR2RGB)).save(out+'/splash-still.png',optimize=True)
