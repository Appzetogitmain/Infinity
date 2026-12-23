import cv2, numpy as np, json
from scipy.ndimage import map_coordinates, gaussian_filter1d
im=cv2.imread('logo.png').astype(float); d=np.sqrt(((255-im)**2).sum(2)); mask=np.clip(d/60,0,1)   # ink coverage-ish
sym=mask.copy(); sym[752:]=0
# rough path, one continuous stroke: inner cut end, left loop, diagonal, right loop, end
P=np.array([(542,470),(470,422),(387,402),(300,430),(245,490),(233,550),(255,620),(305,665),(360,678),(430,662),(500,605),(620,483),(720,395),(800,345),(870,332),(950,355),(1005,415),(1018,480),(990,560),(920,640),(825,672),(730,640),(625,568)],float)
def resample(P,n):
    s=np.r_[0,np.cumsum(np.hypot(*np.diff(P,axis=0).T))]; t=np.linspace(0,s[-1],n); return np.c_[np.interp(t,s,P[:,0]),np.interp(t,s,P[:,1])]
C=resample(P,240)
def smooth(X,k): return gaussian_filter1d(X,k,axis=0,mode='nearest')
C=smooth(C,4)
for it in range(12):
    T=np.gradient(C,axis=0); T/=np.linalg.norm(T,axis=1)[:,None]; N=np.c_[-T[:,1],T[:,0]]
    r=np.arange(0,85,.5); w=[]
    for sg in (1,-1):
        q=C[:,None]+sg*r[None,:,None]*N[:,None]; v=map_coordinates(sym,[q[...,1],q[...,0]],order=1); out=v<.5; w.append(np.where(out.any(1),r[out.argmax(1)],np.nan))
    a,b=w; W=a+b; ok=np.isfinite(W)&(W>70)&(W<140)
    sh=np.interp(np.arange(len(C)),np.flatnonzero(ok),((a-b)/2)[ok]); Wd=np.interp(np.arange(len(C)),np.flatnonzero(ok),W[ok])
    e=C[[0,-1]]; C=resample(smooth(C+sh[:,None]*N*.8,2.5),240)
Wd=gaussian_filter1d(Wd,3)
# extend/trim both ends to where the ink stops
def endfix(C,Wd):
    t=C[0]-C[3]; t/=np.linalg.norm(t); ext=0
    for k in np.arange(-40,90,.5):
        p=C[0]+k*t
        if map_coordinates(sym,[[p[1]],[p[0]]],order=1)[0]>.5: ext=k
        elif k>0: break
    return np.r_[[C[0]+ext*t],C[4 if ext<0 else 1:]] , ext
C,e0=endfix(C,Wd); C=C[::-1]; C,e1=endfix(C,Wd); C=resample(C[::-1],240); print('ends',e0,e1,'width',Wd.min(),Wd.max())
# check overlap
T=np.gradient(C,axis=0); T/=np.linalg.norm(T,axis=1)[:,None]; N=np.c_[-T[:,1],T[:,0]]
poly=np.r_[C+N*Wd[:,None]/2,(C-N*Wd[:,None]/2)[::-1]]
rec=np.zeros(sym.shape,np.uint8)
for i in range(239): cv2.fillConvexPoly(rec,np.round(np.array([C[i]+N[i]*Wd[i]/2,C[i+1]+N[i+1]*Wd[i+1]/2,C[i+1]-N[i+1]*Wd[i+1]/2,C[i]-N[i]*Wd[i]/2])).astype(np.int32),1)
s=sym>.5; print('IoU',(s&(rec>0)).sum()/(s|(rec>0)).sum())
# letters
big=cv2.resize(mask,None,fx=4,fy=4,interpolation=cv2.INTER_CUBIC); big[:752*4]=0; big=cv2.GaussianBlur(big,(0,0),2)
cs,_=cv2.findContours((big>.5).astype(np.uint8),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE); L=[]
for c in cs:
    if cv2.contourArea(c)<4000: continue
    c=c[:,0].astype(float)/4; c=gaussian_filter1d(c,3,axis=0,mode='wrap'); c=cv2.approxPolyDP(c.astype(np.float32)[:,None],.12,True)[:,0]; L.append(c)
L.sort(key=lambda c:c[:,0].min()); print('letters',[(len(c),[int(x) for x in (*c.min(0),*c.max(0))]) for c in L])
json.dump({'path':C.tolist(),'width':Wd.tolist(),'letters':[c.tolist() for c in L]},open('logo.json','w'))
# colour image with ink spread outward so edges stay clean
col=cv2.imread('logo.png'); solid=cv2.erode((sym>.98).astype(np.uint8),np.ones((9,9))); col=cv2.inpaint(cv2.resize(col,(627,627),interpolation=cv2.INTER_AREA),1-cv2.resize(solid,(627,627),interpolation=cv2.INTER_NEAREST),3,cv2.INPAINT_TELEA); cv2.imwrite('ink.png',cv2.GaussianBlur(col,(0,0),2))
o=cv2.imread('logo.png'); o[rec>0]=(o[rec>0]*.4+np.array([0,200,0])*.6); 
for p in C[::6]: cv2.circle(o,tuple(int(v) for v in p),4,(0,0,255),-1)
cv2.imwrite('check.png',np.hstack([cv2.resize(o,(627,627)),cv2.imread('ink.png')]))
