import cv2, numpy as np, os, sys
R=sys.argv[1]; res=R+'/frontend/customer-app/android/app/src/main/res'
im=cv2.imread('logo.png').astype(np.float32); ink=cv2.resize(cv2.imread('ink.png'),(1254,1254),interpolation=cv2.INTER_CUBIC).astype(np.float32)
al=np.clip(np.linalg.norm(255-im,axis=2)/np.maximum(np.linalg.norm(255-ink,axis=2),1),0,1); al[752:]=0; al=np.clip((al-.06)/.88,0,1)
rgb=np.where(al[...,None]>.97,im,ink); x0,x1,y0,y1=174,1080,271,734
sym=np.dstack([rgb,al*255])[y0:y1,x0:x1]
def place(canvas,width):
    s=width/(x1-x0); p=sym.copy(); p[...,:3]*=p[...,3:]/255; w,h=round(width),round((y1-y0)*s); q=cv2.resize(p,(w,h),interpolation=cv2.INTER_AREA if s<1 else cv2.INTER_CUBIC)
    out=np.zeros((canvas,canvas,4),np.float32); a,b=(canvas-h)//2,(canvas-w)//2; out[a:a+h,b:b+w]=np.clip(q,0,255); return out   # premultiplied
def straight(p): a=np.maximum(p[...,3:],1e-3)/255; return np.dstack([np.clip(p[...,:3]/a,0,255),p[...,3]]).round().astype(np.uint8)
def on_white(c,w,shape=None):
    p=place(c*4,w*4); o=p[...,:3]+255*(1-p[...,3:]/255); m=np.zeros((c*4,c*4),np.uint8); n=c*4
    if shape is None: return cv2.resize(np.clip(o,0,255).astype(np.uint8),(c,c),interpolation=cv2.INTER_AREA)
    if shape=='circle': cv2.circle(m,(n//2,n//2),int(n*.46),255,-1)
    else:
        a,b,r=int(n*.06),int(n*.94),int(n*.19); cv2.rectangle(m,(a+r,a),(b-r,b),255,-1); cv2.rectangle(m,(a,a+r),(b,b-r),255,-1)
        for x in (a+r,b-r):
            for y in (a+r,b-r): cv2.circle(m,(x,y),r,255,-1)
    q=np.dstack([np.clip(o,0,255)*(m[...,None]/255),m]).astype(np.float32); return straight(cv2.resize(q,(c,c),interpolation=cv2.INTER_AREA))
for d,k in dict(mdpi=1,hdpi=1.5,xhdpi=2,xxhdpi=3,xxxhdpi=4).items():
    p=f'{res}/mipmap-{d}/'; c=int(108*k); f=straight(place(c,c*.56)); cv2.imwrite(p+'ic_launcher_foreground.png',f)
    c=int(48*k); cv2.imwrite(p+'ic_launcher.png',on_white(c,c*.66,'sq')); cv2.imwrite(p+'ic_launcher_round.png',on_white(c,c*.68,'circle'))
cv2.imwrite(R+'/design/logo/play-store-icon-512.png',on_white(512,512*.72))
cv2.imwrite(R+'/design/logo/symbol-transparent.png',straight(place(1024,960)))
ios=R+'/frontend/customer-app/ios/InfinityCustomer/Images.xcassets/AppIcon.appiconset/'; assert os.path.isdir(ios); cv2.imwrite(ios+'icon-1024.png',on_white(1024,1024*.72))
open(ios+'Contents.json','w',newline='\n').write('{\n  "images": [\n    { "filename": "icon-1024.png", "idiom": "universal", "platform": "ios", "size": "1024x1024" }\n  ],\n  "info": { "author": "xcode", "version": 1 }\n}\n')
f=place(432,432*.56); P=[]
for r in (216,): 
    o=(f[...,:3]+255*(1-f[...,3:]/255)); v=np.full((432,432,3),200,np.float32); m=np.zeros((432,432),np.uint8); cv2.circle(m,(216,216),144,1,-1); P.append(np.where(m[...,None]>0,o,v))
b=cv2.imread(f'{res}/mipmap-xxxhdpi/ic_launcher.png',-1).astype(np.float32); b=cv2.resize(b,(432,432)); P.append(b[...,:3]*b[...,3:]/255+200*(1-b[...,3:]/255)); cv2.imwrite('icons.png',np.hstack(P).astype(np.uint8))
