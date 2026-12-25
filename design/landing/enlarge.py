"""Enlarges the pictures of the services 4x with Real-ESRGAN, every <count>-th from <index>. Run it from the main folder.

python design/landing/enlarge.py <index> <count> <model.onnx> <out folder>"""
import sys,os
import cv2,numpy as np,onnxruntime as ort,time
A='apps/customer-app/src/images/'
P=dict(mobility=(2.0,(89,94)),food=(1.64,(112,107)),grocery=(2.08,(100,47)),repairs=(1.48,(154,85)),healthcare=(1.68,(120,84)),fitness=(1.92,(112,75)),b2b=(1.6,(146,63)),beauty=(1.48,(177,66)),laundry=(1.8,(130,70)))
P['home-services']=(1.76,(105,87)); P['pet-care']=(1.68,(121,79))
i,n=int(sys.argv[1]),int(sys.argv[2]); OUT=sys.argv[4]; os.makedirs(OUT,exist_ok=True)
o=ort.SessionOptions(); o.intra_op_num_threads=max(2,(os.cpu_count()-2)//n); S=ort.InferenceSession(sys.argv[3],o,providers=['CPUExecutionProvider'])
def up(im): x=cv2.cvtColor(im,cv2.COLOR_BGR2RGB).astype(np.float32).transpose(2,0,1)[None]/255; y=S.run(None,{'input':x})[0][0].transpose(1,2,0); return cv2.cvtColor((np.clip(y,0,1)*255).round().astype(np.uint8),cv2.COLOR_RGB2BGR)
for k in list(P)[i::n]:
    t=time.time(); s,(x,y)=P[k]; orb=cv2.imread(A+f'orbit-{k}.png',-1); jpg=cv2.imread(A+f'{k}.jpg'); al=orb[...,3]; ys,xs=np.where(al>128); x0,y0,x1,y1=xs.min(),ys.min(),xs.max()+1,ys.max()+1
    w,h=round((x1-x0)*s),round((y1-y0)*s); m=14; X0,Y0,X1,Y1=max(0,x-m),max(0,y-m),min(jpg.shape[1],x+w+m),min(jpg.shape[0],y+h+m)
    big=up(jpg[Y0:Y1,X0:X1]); ba=up(cv2.merge([al]*3))[...,0]   # 4x of the small picture's alpha
    M=np.float32([[s,0,(x-X0)*4-x0*s*0],[0,s,(y-Y0)*4-y0*s*0]]); M[0,2]=(x-X0)*4-x0*4*s; M[1,2]=(y-Y0)*4-y0*4*s
    a=cv2.warpAffine(ba,M,(big.shape[1],big.shape[0]),flags=cv2.INTER_CUBIC)
    cv2.imwrite(f'{OUT}/{k}.png',np.dstack([big,a])); print(k,big.shape,round(time.time()-t),'s',flush=True)
