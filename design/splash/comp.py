import cv2, numpy as np
from scipy.ndimage import distance_transform_edt as edt
def flat(res):
    a=cv2.imread('logo.png').astype(np.float32); a=np.clip(a*255/247.,0,255)*(a.min(2,keepdims=True)>=245)+a*(a.min(2,keepdims=True)<245)
    M=np.float32([[1,0,627-631],[0,1,627-656]]); a=cv2.warpAffine(a,M,(1254,1254),borderValue=(255,255,255)); return cv2.resize(a,(res,res),interpolation=cv2.INTER_AREA)
LAST=64            # nothing moves in the 3D scene after this frame
CROSS,CLOSE=21,39  # frames (30 fps) where the ribbon crosses itself and where the loop closes; sound.py hits on both
def source(f): return min(f if f<=34 else 34+2*(f-34) if f<=CLOSE else f+5,LAST)   # double speed at the end, so the loop snaps shut
def pulse(f): return sum(a*(.45 if f==h-1 else np.exp(-(f-h)/d) if f>=h else 0) for h,a,d in ((CROSS,.38,3.5),(CLOSE,1,7)))
def smooth(t): t=np.clip(t,0,1); return t*t*(3-2*t)
def comp(f,res,W0=CLOSE,F0=52,F1=69):
    y,x=(np.mgrid[0:res,0:res]/(res-1)).astype(np.float32); o=np.full((res,res,3),255,np.float32)
    if 2<=f<F1:
        a=cv2.imread(f'frames/{res}_{source(f):03d}.png',-1).astype(np.float32); c,al=a[...,:3],a[...,3:]/255; p=c*al
        solid=(al[...,0]>.99)&(c.max(2)>70)
        if solid.any():      # split each edge pixel into metal and shadow, so edges stay clean
            d,(iy,ix)=edt(~solid,return_indices=True); C=c[iy,ix]; m=np.where(d<4,np.clip(p.max(2)/np.maximum(C.max(2),1),0,al[...,0]),0)[...,None]
        else: m=np.zeros_like(al); C=c
        e=smooth(np.minimum.reduce([x/.12,(1-x)/.12,(y-.08)/.10,(.72-y)/.10]))[...,None]; s=(al-m)*.42*e
        o=C*m+np.array([80,42,26],np.float32)*s+255*(1-m-s); g=smooth((f-1)/7); o=o*g+255*(1-g)
        k=pulse(f)
        if k>.01:        # light bursts out of the metal on each hit
            q=res//6; ink=cv2.resize(m*(255-C),(q,q),interpolation=cv2.INTER_AREA); halo=.55*cv2.GaussianBlur(ink,(0,0),q*.035)+.75*cv2.GaussianBlur(ink,(0,0),q*.085)
            halo=cv2.resize(halo,(res,res),interpolation=cv2.INTER_CUBIC)*smooth(np.minimum.reduce([x,1-x,y,1-y])/.14)[...,None]
            o=o*(1-(1-m)*np.clip(halo/255,0,1)*.62*k)+m*(255-o)*.34*k
            z=1+.018*k; o=cv2.warpAffine(o,np.float32([[z,0,res*.5*(1-z)],[0,z,res*.39*(1-z)]]),(res,res),borderValue=(255,255,255),flags=cv2.INTER_LINEAR)
    L=flat(res); cut=int((752-29)/1254*res); sym=L.copy(); sym[cut:]=255; word=L.copy(); word[:cut]=255
    t=smooth((f-F0)/(F1-F0)); o=o*(1-t)+sym*t
    m=smooth((f-W0-x*9)/11)[...,None]; word=cv2.warpAffine(word,np.float32([[1,0,0],[0,1,.018*res*(1-smooth((f-W0)/18))]]),(res,res),borderValue=(255,255,255),flags=cv2.INTER_LINEAR)
    return np.clip(o*(1-m*(1-word/255)),0,255).round().astype(np.uint8)
