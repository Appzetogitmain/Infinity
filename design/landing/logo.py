"""The logo as numbers: its middle line as one closed loop, its colours along the way, and the name as an outline.

python logo.py <logo.png> <logo.json from design/splash/trace.py> <out.json>"""
import sys,json,numpy as np,cv2
from scipy.ndimage import map_coordinates,gaussian_filter1d
J=json.load(open(sys.argv[2])); G=np.array(J['grid']); C=G[:,12]; im=cv2.imread(sys.argv[1]).astype(np.float32)[...,::-1]
# close the loop under the crossing
a,b=C[-1],C[0]; ta=C[-1]-C[-8]; tb=C[7]-C[0]; ta/=np.linalg.norm(ta); tb/=np.linalg.norm(tb); L=np.linalg.norm(b-a); t=np.linspace(0,1,24)[1:-1,None]
H=(2*t**3-3*t**2+1)*a+(t**3-2*t**2+t)*L*ta+(-2*t**3+3*t**2)*b+(t**3-t**2)*L*tb
m=len(H)//2; P=np.r_[H[m:],C,H[:m]]                       # starts in the middle of the hidden part
blur=np.stack([cv2.GaussianBlur(im[...,c],(0,0),3) for c in range(3)],-1); col=np.stack([map_coordinates(blur[...,c],[C[:,1],C[:,0]],order=1) for c in range(3)],-1)
good=np.arange(8,252); full=np.full((len(P),3),np.nan); off=len(H)-m; full[off+good]=col[good]
idx=np.arange(len(P)); ok=np.isfinite(full[:,0]); per=np.r_[idx[ok]-len(P),idx[ok],idx[ok]+len(P)]
full=np.stack([np.interp(idx,per,np.tile(full[ok,c],3)) for c in range(3)],-1)
s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(np.r_[P,P[:1]],axis=0),axis=1))]; T=s[-1]; s=s[:-1]
d=np.linalg.norm(C[:,None]-((a+b)/2)[None,None],axis=2)[:,0]; k=100+np.argmin(d[100:135]); f0=s[off+k]/T; print('crossing at',f0,'length',T)
N=96; u=np.arange(N)/N; arc=(u+(f0-.5)*(1-np.cos(2*np.pi*u))/2)*T
xp=np.r_[s-T,s,s+T]; Q=np.stack([np.interp(arc,xp,np.tile(P[:,c],3)) for c in (0,1)],-1); K=np.stack([np.interp(arc,xp,np.tile(full[:,c],3)) for c in range(3)],-1)
Q=gaussian_filter1d(Q,.8,axis=0,mode='wrap')
x0,x1,y0,y1=Q[:,0].min(),Q[:,0].max(),Q[:,1].min(),Q[:,1].max(); c=np.array([(x0+x1)/2,(y0+y1)/2]); h=(x1-x0)/2; Q=(Q-c)/h; print('half height',(y1-y0)/2/h,'band',108/h/2,'crossing',Q[48],'hidden',Q[0])
K=K[::4]
# the name, as a path: smooth quadratic curves through the outline
S=[]; W=np.concatenate([np.array(l) for l in J['letters']]); wx0,wy0,wx1,wy1=*W.min(0),*W.max(0); sc=100/(wy1-wy0)
from scipy.interpolate import splprep
def area(l): x,y=l[:,0],l[:,1]; return .5*np.sum(x*np.roll(y,-1)-np.roll(x,-1)*y)
for l in J['letters']:
    l=(np.array(l)-[wx0,wy0])*sc; l=cv2.approxPolyDP(l.astype(np.float32)[:,None],.09,True)[:,0]; S.append('M'+'L'.join(f'{x:.1f} {y:.1f}' for x,y in l)+'Z')
name=''.join(S); print('name',len(name),'box',(wx1-wx0)*sc,100,'letters',len(S))
json.dump(dict(loop=[[round(float(v),4) for v in p] for p in Q],colours=['#%02x%02x%02x'%tuple(int(round(v)) for v in k) for k in K],name=name,box=round(float((wx1-wx0)*sc),1)),open(sys.argv[3],'w'))
print(['#%02x%02x%02x'%tuple(int(round(v)) for v in k) for k in K])
