"""One picture with the 12 services: 4 x 3 cells, each picture standing on the bottom of its cell.

python atlas.py <folder of enlarge.py, with the picture of boxes.py as warehousing.png> <services.webp>
It prints the width and height of each picture in its cell: `boxes` in Stage.tsx."""
import cv2,numpy as np,json,sys,os
from scipy.ndimage import distance_transform_edt
CELL,PAD=480,10
ORDER='mobility food grocery home-services repairs healthcare fitness pet-care warehousing b2b beauty laundry'.split()
def nearest(im,known):
    i=distance_transform_edt(~known,return_distances=False,return_indices=True); return im[i[0],i[1]]
def cut(name):
    if name=='warehousing': g=cv2.imread(f'{sys.argv[1]}/warehousing.png',-1).astype(np.float32); return g[...,:3],g[...,3]/255
    g=cv2.imread(f'{sys.argv[1]}/{name}.png',-1).astype(np.float32); I,a=g[...,:3],g[...,3]/255
    fg=cv2.erode((a>.96).astype(np.uint8),np.ones((9,9)))>0; bg=cv2.erode((a<.04).astype(np.uint8),np.ones((9,9)))>0
    F=cv2.GaussianBlur(nearest(I,fg),(0,0),2); B=cv2.GaussianBlur(nearest(I,bg),(0,0),6); d=F-B; n=(d*d).sum(2)
    m=np.clip(((I-B)*d).sum(2)/np.maximum(n,1),0,1); s=np.clip((a-.42)/.3,0,1); s=s*s*(3-2*s)            # by colour, and by the small picture's own edge
    w=np.clip((np.sqrt(n)-45)/60,0,1); w[fg]=0; m=np.clip((m-.12)/.76,0,1)
    out=np.where(bg,0,w*np.minimum(m,np.clip(a*4,0,1))+(1-w)*s); out[fg]=1
    if name=='b2b':                                                                                        # the holes of the cart are pale background
        pale=(I.min(2)>150)&(np.ptp(I,axis=2)<75); out=np.where(cv2.GaussianBlur(pale.astype(np.float32),(0,0),1.2)>.5,0,out)
    if name=='healthcare':                                                                                 # and the hole under the handle
        mint=(I[...,1]-I[...,2]>5)&(I.min(2)>165); hh,ww=mint.shape; mint[int(hh*.212):]=False; mint[:,:int(ww*.34)]=False; mint[:,int(ww*.66):]=False; out=np.where(cv2.GaussianBlur(cv2.dilate(mint.astype(np.uint8),np.ones((7,7))).astype(np.float32),(0,0),1.2)>.5,0,out)
    c,l,st,_=cv2.connectedComponentsWithStats((out>.3).astype(np.uint8)); out[np.isin(l,[i for i in range(1,c) if st[i,4]<900])]=0   # stray dots
    out=cv2.GaussianBlur(out.astype(np.float32),(0,0),.8); C=np.where((out>.97)[...,None],I,F); return C,out
A=np.zeros((3*CELL,4*CELL,4),np.float32); info={}
for k,n in enumerate(ORDER):
    C,a=cut(n); ys,xs=np.where(a>.25); C,a=C[ys.min():ys.max()+1,xs.min():xs.max()+1],a[ys.min():ys.max()+1,xs.min():xs.max()+1]; h,w=a.shape
    s=min(np.sqrt(.60*CELL*CELL/(w*h)),(CELL-2*PAD)/w,(CELL-2*PAD)/h); W,H=round(w*s),round(h*s)
    p=np.dstack([C*a[...,None],a*255]); p=cv2.resize(p,(W,H),interpolation=cv2.INTER_AREA)
    x,y=(k%4)*CELL+(CELL-W)//2,(k//4)*CELL+CELL-PAD-H; A[y:y+H,x:x+W]=p; info[n]=[round(W/CELL,3),round(H/CELL,3)]
al=np.maximum(A[...,3:],1e-3)/255; O=np.dstack([np.clip(A[...,:3]/al,0,255),A[...,3]]).round().astype(np.uint8)
from PIL import Image
im=Image.fromarray(O[...,[2,1,0,3]],'RGBA'); im.save(sys.argv[2],quality=84,method=6,alpha_quality=92); print(os.path.getsize(sys.argv[2])//1024,'KB'); print(json.dumps(info))
