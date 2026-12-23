# Middle of the ribbon comes from the trace. Each end is a smooth curve to the logo's real corner points.
import json, numpy as np, cv2, sys
m=(np.sqrt(((255-cv2.imread('logo.png').astype(float))**2).sum(2))/60)>.5; m[752:]=0
J=json.load(open('logo.json')); P,Wd=np.array(J['path']),np.array(J['width']); U=np.linspace(-1,1,25)
def build(k):
    C,W=P[k:-k],Wd[k:-k]; T=np.gradient(C,axis=0); T/=np.linalg.norm(T,axis=1)[:,None]; N=np.c_[-T[:,1],T[:,0]]
    M=C[:,None]+U[None,:,None]*W[:,None,None]/2*N[:,None]
    def end(row,t,corners,d):
        # corners ordered to match u=-1..1
        a,b=np.array(corners,float); 
        if np.linalg.norm(row[0]-a)+np.linalg.norm(row[-1]-b)>np.linalg.norm(row[0]-b)+np.linalg.norm(row[-1]-a): a,b=b,a
        E=a+(b-a)*(U[:,None]+1)/2; ln=np.linalg.norm(E-row,axis=1)[:,None]; d=np.array(d)/np.linalg.norm(d); x=np.linspace(0,1,24)[1:,None,None]
        h=lambda a,b,c,e:a*x**3+b*x**2+c*x+e
        return h(2,-3,0,1)*row+h(1,-2,1,0)*ln*t+h(-2,3,0,0)*E+h(1,-1,0,0)*ln*d
    A=end(M[0],-T[0],[(574,433),(507,505)],(.79,.61))[::-1]; B=end(M[-1],T[-1],[(664,529),(585,608)],(-.8,-.6))
    G=np.concatenate([A,M,B]); s=np.r_[0,np.cumsum(np.hypot(*np.diff(G[:,12],axis=0).T))]; x=np.linspace(0,s[-1],260)
    G=np.stack([np.stack([np.interp(x,s,G[:,j,i]) for i in (0,1)],-1) for j in range(25)],1)
    r=np.zeros(m.shape,np.uint8)
    for i in range(259): cv2.fillConvexPoly(r,np.round(G[[i,i+1,i+1,i],[0,0,-1,-1]]).astype(np.int32),1)
    return G,(m&(r>0)).sum()/(m|(r>0)).sum()
best=max(((*build(k),k) for k in range(8,34,2)),key=lambda t:t[1]); print('match',round(best[1],4),'trim',best[2]); J['grid']=best[0].tolist(); json.dump(J,open('logo.json','w'))
